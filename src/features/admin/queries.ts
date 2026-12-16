import "server-only";

import { and, desc, eq } from "drizzle-orm";
import { cache } from "react";
import { z } from "zod";

import { auditLog } from "@/db/schema/audit";
import { user } from "@/db/schema/auth";
import { countPending } from "@/lib/admin/pending";
import { countAdminQueues } from "@/lib/admin/queues";
import { requireAdmin } from "@/lib/authz";
import { ADMIN } from "@/lib/config";
import { AppError } from "@/lib/errors/app-error";

/** Waiting items per admin queue, for the console overview. Never cached. */
export async function getAdminQueueCounts() {
  const actor = await requireAdmin();
  if (!actor.ok) throw new AppError(actor.code);
  const { db } = await import("@/db");
  return countAdminQueues(db);
}

/**
 * The work waiting for the signed-in administrator, each item once (the shell's
 * "Administration" links); `null` for anyone else. Memoised for one request.
 */
export const getAdminPending = cache(async () => {
  const actor = await requireAdmin();
  if (!actor.ok) return null;
  const { db } = await import("@/db");
  return countPending(await countAdminQueues(db));
});

const metadataSchema = z.object({ reason: z.string().optional() });

/**
 * One entity's audit entries (an event, a claim…), newest first, with the actor's
 * display name and the decision reason when there is one. Administrators only.
 */
export async function listAuditTimeline(entityType: string, entityId: string) {
  const actor = await requireAdmin();
  if (!actor.ok) throw new AppError(actor.code);
  if (!z.uuid().safeParse(entityId).success) return [];
  const { db } = await import("@/db");
  const rows = await db
    .select({
      id: auditLog.id,
      action: auditLog.action,
      actorRole: auditLog.actorRole,
      actorName: user.name,
      actorFirstName: user.firstName,
      actorLastName: user.lastName,
      metadata: auditLog.metadata,
      createdAt: auditLog.createdAt,
    })
    .from(auditLog)
    .leftJoin(user, eq(user.id, auditLog.actorId))
    .where(and(eq(auditLog.entityType, entityType), eq(auditLog.entityId, entityId)))
    .orderBy(desc(auditLog.createdAt), desc(auditLog.id))
    .limit(ADMIN.timelineLimit);
  return rows.map(({ actorFirstName, actorLastName, actorName, metadata, ...row }) => {
    const profileName = [actorFirstName, actorLastName].filter(Boolean).join(" ").trim();
    const parsed = metadataSchema.safeParse(metadata);
    return {
      ...row,
      actorName: profileName || actorName,
      reason: parsed.success ? (parsed.data.reason ?? null) : null,
    };
  });
}
