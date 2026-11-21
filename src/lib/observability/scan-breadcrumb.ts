import type { Breadcrumb } from "@sentry/nextjs";

import { SCAN_SYNC } from "@/lib/config";

export const SCAN_SYNC_CATEGORY = "scanner.sync";

export function scanSyncBreadcrumb(crumb: Breadcrumb): Breadcrumb | null {
  const count = crumb.data?.count;
  if (
    crumb.category !== SCAN_SYNC_CATEGORY ||
    typeof count !== "number" ||
    !Number.isInteger(count) ||
    count < 0 ||
    count > SCAN_SYNC.batchSize
  )
    return null;
  return { category: SCAN_SYNC_CATEGORY, data: { count } };
}
