import { and, eq, inArray, lt } from "drizzle-orm";

import type { Database } from "@/db";
import { organizerDocuments, organizers } from "@/db/schema/organizers";

import { RETENTION } from "../config";

const DAY_MS = 86_400_000;

/**
 * Retention (security-privacy.md): supporting documents of organizers rejected more than
 * `RETENTION.rejectedOrganizerDocumentsDays` days ago are deleted, a bounded batch per
 * run. Rows go first; a file whose deletion fails is caught by the orphan cleanup.
 */
export async function purgeRejectedOrganizerDocuments(
  now: Date,
  deps: { db: Database; remove: (publicIds: string[]) => Promise<number> },
) {
  const cutoff = new Date(now.getTime() - RETENTION.rejectedOrganizerDocumentsDays * DAY_MS);
  const expired = deps.db
    .select({ id: organizerDocuments.id })
    .from(organizerDocuments)
    .innerJoin(organizers, eq(organizers.id, organizerDocuments.organizerId))
    .where(and(eq(organizers.status, "rejected"), lt(organizers.reviewedAt, cutoff)))
    .orderBy(organizers.reviewedAt, organizerDocuments.id)
    .limit(RETENTION.documentBatchSize)
    .for("update", { of: organizers, skipLocked: true });
  const deleted = await deps.db
    .delete(organizerDocuments)
    .where(inArray(organizerDocuments.id, expired))
    .returning({ publicId: organizerDocuments.assetPublicId });
  if (deleted.length > 0) await deps.remove(deleted.map((row) => row.publicId));
  return { deleted: deleted.length };
}
