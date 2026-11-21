import { SCAN_SYNC } from "@/lib/config";

import { applyManifest, ScannerAccessChanged, type DeviceScope } from "./device-store";
import type { ManifestPage } from "@/lib/pwa/scanner-types";

export async function scannerRequest<T>(scope: DeviceScope, path: string, init?: RequestInit) {
  const response = await fetch(path, {
    ...init,
    cache: "no-store",
    credentials: "same-origin",
    signal: AbortSignal.timeout(SCAN_SYNC.requestTimeoutMs),
    headers: { ...init?.headers, "X-Scanner-Account": scope.accountId },
  });
  if (response.status === 403) throw new ScannerAccessChanged();
  if (!response.ok) throw new Error("Scanner request failed");
  return (await response.json()) as T;
}

export async function refreshManifest(scope: DeviceScope, eventId: string, cursor: string | null) {
  let after: string | null = null;
  let initialCursor: string | null = null;
  do {
    const query = new URLSearchParams();
    if (cursor) query.set("cursor", cursor);
    if (after) query.set("after", after);
    const page: ManifestPage = await scannerRequest(
      scope,
      `/api/scan/${eventId}/manifest?${query}`,
    );
    initialCursor ??= page.cursor;
    after = page.next;
    await applyManifest(scope, page, after ? null : initialCursor);
  } while (after);
}
