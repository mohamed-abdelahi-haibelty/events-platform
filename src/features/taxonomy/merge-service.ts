import { and, asc, eq, inArray, sql } from "drizzle-orm";
import type { z } from "zod";

import type { Database, Transaction } from "@/db";
import { user } from "@/db/schema/auth";
import { events } from "@/db/schema/events";
import { organizers } from "@/db/schema/organizers";
import { userInterests } from "@/db/schema/user-interests";
import { writeAudit } from "@/lib/audit";
import { AppError } from "@/lib/errors/app-error";

import { lockTaxonomy, usageColumns } from "./admin-service";
import { planMerge } from "./lib/merge";
import type { mergeTaxonomySchema } from "./schemas";
import { taxonomyTables } from "./tables";

type MergeInput = z.output<typeof mergeTaxonomySchema>;

export async function readTaxonomyMerge(db: Database | Transaction, input: MergeInput) {
  const { kind, sourceId, targetId } = input;
  const { table } = taxonomyTables[kind];
  const rows = await db
    .select({
      id: table.id,
      slug: table.slug,
      nameFr: table.nameFr,
      nameAr: table.nameAr,
      nameEn: table.nameEn,
      isActive: table.isActive,
      mergedIntoId: table.mergedIntoId,
      ...usageColumns(db, kind),
    })
    .from(table)
    .where(and(eq(table.isDeleted, false), inArray(table.id, [sourceId, targetId])))
    .orderBy(asc(table.id))
    .limit(2);
  const source = rows.find((row) => row.id === sourceId);
  const target = rows.find((row) => row.id === targetId);
  if (!source || !target) return null;
  const plan = planMerge(
    sourceId,
    targetId,
    rows.map((row) => ({ ...row, kind })),
  );
  return plan.ok && target.isActive ? { source, target } : null;
}

const eventFields = { city: "cityId", domain: "domainId", event_type: "eventTypeId" } as const;

export async function mergeTaxonomy(db: Database, actorId: string, input: MergeInput) {
  const { kind, sourceId, targetId } = input;
  const { table, eventColumn } = taxonomyTables[kind];
  await db.transaction(async (tx) => {
    await lockTaxonomy(tx, actorId, kind);
    // Prevent new references from crossing a merge. Read the preview again under lock.
    await tx
      .select({ id: table.id })
      .from(table)
      .where(inArray(table.id, [sourceId, targetId]))
      .orderBy(asc(table.id))
      .limit(2)
      .for("update");
    const preview = await readTaxonomyMerge(tx, input);
    if (!preview) throw new AppError("INVALID_TRANSITION");
    const now = new Date();
    await tx
      .update(events)
      .set({ [eventFields[kind]]: targetId, updatedAt: now })
      .where(eq(eventColumn, sourceId));
    if (kind === "domain") {
      await tx
        .insert(userInterests)
        .select(
          tx
            .select({
              userId: userInterests.userId,
              domainId: sql<string>`${targetId}::uuid`.as("domain_id"),
              createdAt: userInterests.createdAt,
              updatedAt: sql<Date>`now()`.as("updated_at"),
            })
            .from(userInterests)
            .where(eq(userInterests.domainId, sourceId)),
        )
        .onConflictDoNothing();
      await tx.delete(userInterests).where(eq(userInterests.domainId, sourceId));
    }
    if (kind === "city") {
      await tx
        .update(user)
        .set({ cityId: targetId, updatedAt: now })
        .where(eq(user.cityId, sourceId));
      await tx
        .update(organizers)
        .set({ cityId: targetId, updatedAt: now })
        .where(eq(organizers.cityId, sourceId));
    }
    await tx
      .update(table)
      .set({ mergedIntoId: targetId, updatedAt: now })
      .where(eq(table.mergedIntoId, sourceId));
    await tx
      .update(table)
      .set({ mergedIntoId: targetId, wasUsed: true, isActive: false, updatedAt: now })
      .where(eq(table.id, sourceId));
    await tx.update(table).set({ wasUsed: true, updatedAt: now }).where(eq(table.id, targetId));
    await writeAudit(tx, {
      actorId,
      actorRole: "admin",
      action: "taxonomy.merged",
      entityType: kind,
      entityId: sourceId,
      metadata: { relatedId: targetId, count: preview.source.eventCount },
    });
  });
}
