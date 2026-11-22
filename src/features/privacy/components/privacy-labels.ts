import type { Status } from "@/components/status-badge";

import type { DataRequestStatus } from "../lib/requests";

/** Badge tone of each request status, shared by the account and admin screens. */
export const DATA_REQUEST_BADGE: Record<DataRequestStatus, Status> = {
  open: "pending",
  in_progress: "confirmed",
  closed: "archived",
};
