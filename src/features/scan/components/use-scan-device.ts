"use client";

import { useEffect, useState } from "react";

import { refreshManifest } from "../device-network";
import {
  openScannerScope,
  readDeviceState,
  ScannerAccessChanged,
  wipeScannerManifest,
} from "../device-store";
import type { ScannerManifest } from "@/lib/pwa/scanner-types";

export function useScanDevice(eventId: string, accountId: string | undefined) {
  const [manifest, setManifest] = useState<ScannerManifest | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    async function prepare() {
      try {
        const scope = await openScannerScope(eventId, accountId);
        if (!scope || !active) return;
        try {
          const cached = await readDeviceState(scope);
          if (active) setManifest(cached.manifest);
          if (navigator.onLine)
            await refreshManifest(scope, eventId, cached.manifest?.cursor ?? null);
          const latest = await readDeviceState(scope);
          if (active) setManifest(latest.manifest);
        } catch (error) {
          if (error instanceof ScannerAccessChanged) {
            await wipeScannerManifest(scope);
            if (active) setManifest(null);
          }
          throw error;
        }
      } catch {
        if (active) setFailed(true);
      }
    }
    void prepare();
    return () => {
      active = false;
    };
  }, [accountId, eventId]);
  return { manifest, failed };
}
