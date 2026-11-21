import { SCAN_SYNC } from "@/lib/config";
import type { SyncItem } from "@/lib/pwa/scanner-types";

export function retryDelay(failures: number, random = Math.random()) {
  const base = Math.min(
    SCAN_SYNC.retryMaxMs,
    SCAN_SYNC.retryBaseMs * 2 ** Math.max(0, failures - 1),
  );
  return Math.round(base * (0.5 + 0.5 * random));
}

export function scanTransition(result: SyncItem) {
  switch (result.outcome) {
    case "retry":
      return { kind: "keep" as const };
    case "rejected":
      return { kind: "reject" as const, code: result.code };
    case "duplicate":
    case "synced":
      return { kind: "remove" as const };
  }
}
