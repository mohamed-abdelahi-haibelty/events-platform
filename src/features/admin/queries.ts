import "server-only";

import { countAdminQueues } from "@/lib/admin/queues";
import { requireAdmin } from "@/lib/authz";
import { AppError } from "@/lib/errors/app-error";

/** Waiting items per admin queue, for the console overview. Never cached. */
export async function getAdminQueueCounts() {
  const actor = await requireAdmin();
  if (!actor.ok) throw new AppError(actor.code);
  const { db } = await import("@/db");
  return countAdminQueues(db);
}
