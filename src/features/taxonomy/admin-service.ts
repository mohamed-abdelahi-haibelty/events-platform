import { and, asc, eq, isNull, sql } from "drizzle-orm";
import type { z } from "zod";

import type { Database, Transaction } from "@/db";
import { events } from "@/db/schema/events";
import { organizers } from "@/db/schema/organizers";
import { user } from "@/db/schema/auth";
import { userInterests } from "@/db/schema/user-interests";
import { isAccountSuspended } from "@/lib/authz/session";
import { writeAudit } from "@/lib/audit";
import { TAXONOMY } from "@/lib/config";
import { AppError } from "@/lib/errors/app-error";

import type { TaxonomyKind } from "./lib/merge";
import { generateSlug } from "./lib/slug";
import type { saveTaxonomySchema, taxonomyItemSchema } from "./schemas";
import { taxonomyTables } from "./tables";

export async function lockTaxonomy(tx: Transaction, actorId: string, kind: TaxonomyKind) {
  const [actor] = await tx
    .select({ role: user.role, banned: user.banned, banExpires: user.banExpires })
    .from(user)
    .where(eq(user.id, actorId))
    .limit(1)
    .for("share");
  if (actor?.role !== "admin" || isAccountSuspended(actor)) {
    throw new AppError("FORBIDDEN");
  }
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`taxonomy:${kind}`}, 0))`);
}

export function usageColumns(db: Database | Transaction, kind: TaxonomyKind) {
  const { table, eventColumn } = taxonomyTables[kind];
  return {
    eventCount: db.$count(events, eq(eventColumn, table.id)),
    interestCount:
      kind === "domain"
        ? db.$count(userInterests, eq(userInterests.domainId, table.id))
        : sql<number>`0`,
    profileCount:
      kind === "city" ? db.$count(user, eq(user.cityId, sql`${table.id}::text`)) : sql<number>`0`,
    organizerCount:
      kind === "city" ? db.$count(organizers, eq(organizers.cityId, table.id)) : sql<number>`0`,
  };
}

export async function saveTaxonomy(
  db: Database,
  actorId: string,
  input: z.output<typeof saveTaxonomySchema>,
) {
  const { kind, id, slug, ...values } = input;
  const { table } = taxonomyTables[kind];
  return db.transaction(async (tx) => {
    await lockTaxonomy(tx, actorId, kind);
    const [current] = id
      ? await tx
          .select({
            slug: table.slug,
            wasUsed: table.wasUsed,
            isDeleted: table.isDeleted,
            mergedIntoId: table.mergedIntoId,
          })
          .from(table)
          .where(eq(table.id, id))
          .limit(1)
          .for("update")
      : [];
    if (id && (!current || current.isDeleted)) throw new AppError("NOT_FOUND");
    if (current?.mergedIntoId) throw new AppError("INVALID_TRANSITION");
    if (current?.wasUsed && slug && slug !== current.slug) throw new AppError("CONFLICT");
    if (!id && (await tx.$count(table, eq(table.isDeleted, false))) >= TAXONOMY.maxEntriesPerList) {
      throw new AppError("TAXONOMY_LIST_FULL");
    }
    let nextSlug = slug || current?.slug;
    if (!nextSlug) {
      // Limit the candidates by using only the generated base and its possible suffixes.
      const base = [values.nameFr, values.nameAr, values.nameEn]
        .map((name) => generateSlug(name, new Set()))
        .find(Boolean);
      if (!base) throw new AppError("VALIDATION_FAILED");
      const prefix = base.slice(0, 44);
      const taken = await tx
        .select({ slug: table.slug })
        .from(table)
        .where(sql`${table.slug} like ${`${prefix}%`}`)
        .orderBy(asc(table.slug))
        .limit(TAXONOMY.maxEntriesPerList + 1);
      nextSlug = generateSlug(base, new Set(taken.map((row) => row.slug))) ?? undefined;
      if (!nextSlug) throw new AppError("VALIDATION_FAILED");
    }
    if (nextSlug !== current?.slug && (await tx.$count(table, eq(table.slug, nextSlug)))) {
      throw new AppError("TAXONOMY_SLUG_TAKEN");
    }
    const projection = { id: table.id, slug: table.slug };
    const row = { ...values, slug: nextSlug };
    const [saved] = id
      ? await tx
          .update(table)
          .set({ ...row, updatedAt: new Date() })
          .where(eq(table.id, id))
          .returning(projection)
      : await tx.insert(table).values(row).returning(projection);
    if (!saved) throw new AppError("NOT_FOUND");
    await writeAudit(tx, {
      actorId,
      actorRole: "admin",
      action: id ? "taxonomy.updated" : "taxonomy.created",
      entityType: kind,
      entityId: saved.id,
    });
    return saved;
  });
}

export async function deleteTaxonomy(
  db: Database,
  actorId: string,
  input: z.output<typeof taxonomyItemSchema>,
) {
  const { kind, id } = input;
  const { table } = taxonomyTables[kind];
  return db.transaction(async (tx) => {
    await lockTaxonomy(tx, actorId, kind);
    const [deleted] = await tx
      .update(table)
      .set({ isDeleted: true, isActive: false, updatedAt: new Date() })
      .where(
        and(
          eq(table.id, id),
          eq(table.isDeleted, false),
          eq(table.wasUsed, false),
          isNull(table.mergedIntoId),
        ),
      )
      .returning({ id: table.id });
    if (!deleted) throw new AppError("CONFLICT");
    await writeAudit(tx, {
      actorId,
      actorRole: "admin",
      action: "taxonomy.deleted",
      entityType: kind,
      entityId: id,
    });
  });
}
