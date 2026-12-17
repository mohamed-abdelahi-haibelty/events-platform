"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { SCAN_SYNC } from "@/lib/config";
import { SCANNER_DATA_CHANNEL } from "@/lib/pwa/idb";
import type { QueuedScan, ScannerManifest, SyncItem } from "@/lib/pwa/scanner-types";

import {
  discardDeviceScans,
  ScannerNetworkError,
  SCANNER_SYNC_PREFIX,
  syncDevice,
} from "../device-network";
import {
  countEventQueue,
  expireScannerManifests,
  openScannerScope,
  readDeviceState,
  readRegistrationNames,
  ScannerAccessChanged,
  type DeviceScope,
} from "../device-store";
import { retryDelay } from "../lib/queue-state";

type DeviceView = {
  scope: DeviceScope;
  manifest: ScannerManifest | null;
  pending: QueuedScan[];
  rejected: QueuedScan[];
  /** Names of the rejected scans' registrations, when this device's list has them. */
  names: Record<string, string>;
  eventQueueCount: number;
};

type DeviceProblem = "storage" | "network" | "access";

export function useScanDevice(eventId: string, accountId: string | undefined) {
  const [view, setView] = useState<DeviceView | null>(null);
  const [problem, setProblem] = useState<DeviceProblem | null>(null);
  const [duplicates, setDuplicates] = useState<Extract<SyncItem, { outcome: "duplicate" }>[]>([]);
  const wake = useRef<((reason: "scan" | "retry") => void) | null>(null);

  useEffect(() => {
    let active = true;
    let scope: DeviceScope | null = null;
    let running = false;
    let requested = false;
    let failures = 0;
    let pendingCount = 0;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    let expiryTimer: ReturnType<typeof setTimeout> | undefined;
    let retryAt = 0;

    function handleFailure(error: unknown) {
      if (!active) return;
      if (error instanceof ScannerAccessChanged) {
        scope = null;
        setView(null);
        setDuplicates([]);
        setProblem("access");
      } else if (error instanceof ScannerNetworkError) {
        setProblem("network");
      } else {
        setProblem("storage");
      }
    }

    async function update() {
      const current = scope;
      if (!active || !current) return;
      try {
        const state = await readDeviceState(current);
        const pending = state.queue.filter((entry) => entry.state.kind === "pending");
        const rejected = state.queue.filter((entry) => entry.state.kind === "rejected");
        const [eventQueueCount, names] = await Promise.all([
          state.manifest?.canDiscard ? countEventQueue(eventId) : state.queue.length,
          rejected.length
            ? readRegistrationNames(
                current,
                rejected.map((entry) => entry.registrationId),
              )
            : {},
        ]);
        if (!active || scope !== current) return;
        pendingCount = pending.length;
        setView({
          scope: current,
          manifest: state.manifest,
          pending,
          rejected,
          names,
          eventQueueCount,
        });
        clearTimeout(expiryTimer);
        if (state.manifest) {
          expiryTimer = setTimeout(
            () => {
              setDuplicates([]);
              void expireScannerManifests().then(update).catch(handleFailure);
            },
            Math.min(2_147_483_647, Math.max(0, state.manifest.expiresAt - Date.now())),
          );
        }
      } catch (error) {
        handleFailure(error);
      }
    }

    async function sync(refresh: boolean) {
      if (!active || !scope || !navigator.onLine) return;
      if (running) {
        requested = true;
        return;
      }
      if (Date.now() < retryAt) return;
      running = true;
      clearTimeout(retryTimer);
      try {
        const result = await syncDevice(scope, eventId, refresh);
        if (!active) return;
        const latest = result.results.filter((item) => item.outcome === "duplicate");
        if (latest.length) setDuplicates(latest);
        if (result.results.some((item) => item.outcome === "retry"))
          throw new ScannerNetworkError();
        failures = 0;
        retryAt = 0;
        setProblem(null);
        requested ||= result.more;
      } catch (error) {
        handleFailure(error);
        if (active && scope) {
          const delay = retryDelay(++failures);
          retryAt = Date.now() + delay;
          retryTimer = setTimeout(() => void sync(true), delay);
        }
      } finally {
        running = false;
        void update();
        if (requested && !retryAt) {
          requested = false;
          void sync(false);
        }
      }
    }

    function reconnect() {
      retryAt = 0;
      void sync(true);
    }

    function foreground() {
      if (document.visibilityState !== "visible") return;
      void expireScannerManifests().then(update).catch(handleFailure);
      reconnect();
    }

    async function initialize() {
      try {
        const current = await openScannerScope(eventId, accountId);
        if (!active) return;
        scope = current;
        await update();
        await sync(true);
      } catch (error) {
        handleFailure(error);
      }
    }

    wake.current = (reason) => {
      if (reason === "retry") {
        if (scope) reconnect();
        else void initialize();
        return;
      }
      void update();
      if (navigator.onLine) void sync(false);
      else void scheduleBackgroundSync(eventId).catch(() => undefined);
    };

    const channel =
      typeof BroadcastChannel === "function" ? new BroadcastChannel(SCANNER_DATA_CHANNEL) : null;
    if (channel) channel.onmessage = () => void update();
    const poller = setInterval(() => {
      if (pendingCount > 0) void sync(false);
    }, SCAN_SYNC.pollMs);
    window.addEventListener("online", reconnect);
    document.addEventListener("visibilitychange", foreground);
    void initialize();

    return () => {
      active = false;
      clearTimeout(expiryTimer);
      clearTimeout(retryTimer);
      clearInterval(poller);
      window.removeEventListener("online", reconnect);
      document.removeEventListener("visibilitychange", foreground);
      channel?.close();
      wake.current = null;
    };
  }, [accountId, eventId]);

  const onQueued = useCallback(() => wake.current?.("scan"), []);
  const retry = useCallback(() => wake.current?.("retry"), []);
  /** Resolves to whether the scans were deleted; a failure shows as the device problem. */
  async function discard() {
    if (!view?.manifest?.canDiscard) return false;
    try {
      await discardDeviceScans(view.scope, eventId, view.manifest.cursor);
      return true;
    } catch (error) {
      setProblem(error instanceof ScannerNetworkError ? "network" : "storage");
      return false;
    }
  }

  return { view, duplicates, problem, onQueued, retry, discard };
}

async function scheduleBackgroundSync(eventId: string) {
  const registration = await navigator.serviceWorker?.getRegistration();
  const sync = (
    registration as
      | (ServiceWorkerRegistration & {
          sync?: { register(tag: string): Promise<void> };
        })
      | undefined
  )?.sync;
  await sync?.register(`${SCANNER_SYNC_PREFIX}${eventId}`);
}
