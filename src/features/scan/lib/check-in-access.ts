import "server-only";

import type { Transaction } from "@/db";
import { lockEventForCheckIn } from "@/features/checkin/service";
import { hasOption } from "@/features/options/lib/has-option";
import { activeScanGrant } from "@/lib/authz/scopes";
import { AppError } from "@/lib/errors/app-error";

/** Locks the option and live grant until the corresponding validation commits. */
export async function lockScanEvent(
  tx: Transaction,
  eventId: string,
  agentId: string | null,
  mode: "share" | "no key update" = "share",
) {
  const event = await lockEventForCheckIn(tx, eventId, mode);
  if (!hasOption(event, "qr_scan")) throw new AppError("OPTION_NOT_ACTIVE");
  if (agentId && !(await activeScanGrant(tx, agentId, eventId))) throw new AppError("FORBIDDEN");
  return event;
}
