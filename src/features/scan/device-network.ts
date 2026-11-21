import { SCAN_SYNC } from "@/lib/config";
import type { ManifestPage, QueuedScan, SyncItem } from "@/lib/pwa/scanner-types";

import {
  applyManifest,
  attemptBatch,
  discardEventQueue,
  readDeviceState,
  ScannerAccessChanged,
  type DeviceScope,
  wipeScannerManifest,
} from "./device-store";

export class ScannerNetworkError extends Error {}

async function scannerRequest<T>(scope: DeviceScope, path: string, init?: RequestInit) {
  const abort = new AbortController();
  const timeout = setTimeout(() => abort.abort(), SCAN_SYNC.requestTimeoutMs);
  try {
    const response = await fetch(path, {
      ...init,
      cache: "no-store",
      credentials: "same-origin",
      signal: abort.signal,
      headers: { ...init?.headers, "X-Scanner-Account": scope.accountId },
    });
    if (response.status === 403) throw new ScannerAccessChanged();
    if (!response.ok) throw new ScannerNetworkError();
    return (await response.json()) as T;
  } catch (error) {
    if (error instanceof ScannerAccessChanged) throw error;
    throw new ScannerNetworkError();
  } finally {
    clearTimeout(timeout);
  }
}

function getManifestPage(
  scope: DeviceScope,
  eventId: string,
  cursor: string | null,
  after?: string,
) {
  const query = new URLSearchParams();
  if (cursor) query.set("cursor", cursor);
  if (after) query.set("after", after);
  return scannerRequest<ManifestPage>(scope, `/api/scan/${eventId}/manifest?${query}`);
}

function sendBatch(
  scope: DeviceScope,
  eventId: string,
  cursor: string | null,
  attempts: readonly QueuedScan[],
) {
  return scannerRequest<{ manifest: ManifestPage; results: SyncItem[] }>(
    scope,
    `/api/scan/${eventId}/sync`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        cursor,
        attempts: attempts.map((scan) => ({
          clientUuid: scan.clientUuid,
          eventDayId: scan.eventDayId,
          deviceId: scan.deviceId,
          registrationId: scan.registrationId,
          scannedAt: scan.scannedAt,
          method: scan.method,
          ...(scan.method === "qr" ? { token: scan.token } : {}),
        })),
      }),
    },
  );
}

async function saveManifestPages(
  scope: DeviceScope,
  eventId: string,
  cursor: string | null,
  firstPage: ManifestPage,
  results: readonly SyncItem[],
) {
  let page = firstPage;
  while (page.next) {
    await applyManifest(scope, page, null);
    page = await getManifestPage(scope, eventId, cursor, page.next);
  }
  // A scan stops counting as pending only after the server's used-set is durable too.
  await applyManifest(scope, page, firstPage.cursor, results);
}

function withSyncLock<T>(eventId: string, run: () => Promise<T>) {
  return navigator.locks ? navigator.locks.request(`hec-scanner:${eventId}`, run) : run();
}

export function syncDevice(scope: DeviceScope, eventId: string, refresh = true) {
  return withSyncLock(eventId, async () => {
    try {
      const { manifest, queue } = await readDeviceState(scope);
      const pending = queue.filter((item) => item.state.kind === "pending");
      const cursor = manifest?.cursor ?? null;
      if (!pending.length) {
        if (refresh)
          await saveManifestPages(
            scope,
            eventId,
            cursor,
            await getManifestPage(scope, eventId, cursor),
            [],
          );
        return { results: [], more: false };
      }
      const batch = pending.slice(0, SCAN_SYNC.batchSize);
      await attemptBatch(scope, batch);
      const response = await sendBatch(scope, eventId, cursor, batch);
      await saveManifestPages(scope, eventId, cursor, response.manifest, response.results);
      return { results: response.results, more: pending.length > batch.length };
    } catch (error) {
      if (error instanceof ScannerAccessChanged) await wipeScannerManifest(scope);
      throw error;
    }
  });
}

export function discardDeviceScans(scope: DeviceScope, eventId: string, cursor: string | null) {
  return withSyncLock(eventId, async () => {
    const verified = await getManifestPage(scope, eventId, cursor);
    if (!verified.canDiscard || verified.accountId !== scope.accountId)
      throw new ScannerAccessChanged();
    await discardEventQueue(scope, eventId);
  });
}

export const SCANNER_SYNC_PREFIX = "hec-scanner:";

export function scannerSyncEventId(tag: string) {
  const candidate = tag.startsWith(SCANNER_SYNC_PREFIX)
    ? tag.slice(SCANNER_SYNC_PREFIX.length)
    : "";
  return /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i.test(candidate)
    ? candidate
    : null;
}
