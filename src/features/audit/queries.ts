import "server-only";

import { and, desc, eq, gte, inArray, lt, sql, type SQL } from "drizzle-orm";
import { z } from "zod";

import type { Database } from "@/db";
import { auditLog } from "@/db/schema/audit";
import { user } from "@/db/schema/auth";
import { organizers } from "@/db/schema/organizers";
import { listEventTitles } from "@/features/events/event-titles";
import { requireAdmin } from "@/lib/authz";
import { AUDIT, type Locale } from "@/lib/config";
import { AppError } from "@/lib/errors/app-error";
import type { KeysetCursor } from "@/lib/keyset-cursor";

import { AUDIT_FAMILIES } from "./lib/families";
import { auditDayRange, type AuditFilters } from "./lib/filters";

/** Postgres keeps microseconds; the cursor must too (see `KeysetCursor`). */
const cursorAt = sql<string>`to_char(${auditLog.createdAt} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;

const metadataSchema = z
  .object({
    count: z.number().optional(),
    relatedId: z.string().optional(),
    from: z.string().optional(),
    to: z.string().optional(),
    reason: z.string().optional(),
    format: z.enum(["csv", "xlsx", "pdf"]).optional(),
    filters: z.record(z.string(), z.union([z.string(), z.boolean()])).optional(),
  })
  .catch({});
export type AuditMetadata = z.infer<typeof metadataSchema>;

async function authorize() {
  const actor = await requireAdmin();
  if (!actor.ok) throw new AppError(actor.code);
  return actor.value;
}

/** The filter as SQL; `null` when it can match nothing (an unknown actor e-mail). */
async function conditions(db: Database, filters: AuditFilters): Promise<SQL[] | null> {
  const where: SQL[] = [];
  if (filters.family) where.push(inArray(auditLog.action, [...AUDIT_FAMILIES[filters.family]]));
  if (filters.actor) {
    if ("id" in filters.actor) where.push(eq(auditLog.actorId, filters.actor.id));
    else {
      const [account] = await db
        .select({ id: user.id })
        .from(user)
        .where(eq(user.email, filters.actor.email))
        .limit(1);
      if (!account) return null;
      where.push(eq(auditLog.actorId, account.id));
    }
  }
  if (filters.entityType) where.push(eq(auditLog.entityType, filters.entityType));
  if (filters.entity) where.push(eq(auditLog.entityId, filters.entity));
  const range = auditDayRange(filters);
  if (range.from) where.push(gte(auditLog.createdAt, range.from));
  if (range.before) where.push(lt(auditLog.createdAt, range.before));
  return where;
}

const entryColumns = {
  id: auditLog.id,
  action: auditLog.action,
  actorId: auditLog.actorId,
  actorRole: auditLog.actorRole,
  entityType: auditLog.entityType,
  entityId: auditLog.entityId,
  metadata: auditLog.metadata,
  createdAt: auditLog.createdAt,
  cursorAt,
};
async function readPage(db: Database, where: SQL[], cursor: KeysetCursor | null, size: number) {
  const before = cursor
    ? [
        sql`(${auditLog.createdAt}, ${auditLog.id}) < (${cursor.at}::timestamptz, ${cursor.id}::uuid)`,
      ]
    : [];
  return db
    .select(entryColumns)
    .from(auditLog)
    .where(and(...where, ...before))
    .orderBy(desc(auditLog.createdAt), desc(auditLog.id))
    .limit(size);
}
type EntryRow = Awaited<ReturnType<typeof readPage>>[number];

const displayName = (row: { name: string; firstName: string | null; lastName: string | null }) =>
  [row.firstName, row.lastName].filter(Boolean).join(" ").trim() || row.name || null;

/** Actor names and entity labels (event title, organizer or account name): bounded IN reads. */
async function withNames(db: Database, rows: EntryRow[], locale: Locale) {
  const ids = (type: string) => [
    ...new Set(rows.filter((row) => row.entityType === type).map((row) => row.entityId)),
  ];
  const userIds = [
    ...new Set([...rows.flatMap((row) => (row.actorId ? [row.actorId] : [])), ...ids("user")]),
  ];
  const organizerIds = ids("organizer");
  const [people, organizerRows, titles] = await Promise.all([
    userIds.length
      ? db
          .select({
            id: user.id,
            name: user.name,
            firstName: user.firstName,
            lastName: user.lastName,
          })
          .from(user)
          .where(inArray(user.id, userIds))
      : [],
    organizerIds.length
      ? db
          .select({ id: organizers.id, name: organizers.name })
          .from(organizers)
          .where(inArray(organizers.id, organizerIds))
      : [],
    listEventTitles(ids("event"), locale),
  ]);
  const names = new Map(people.map((row) => [row.id, displayName(row)]));
  const organizerNames = new Map(organizerRows.map((row) => [row.id, row.name]));
  return rows.map(({ metadata, ...row }) => ({
    ...row,
    metadata: metadataSchema.parse(metadata),
    actorName: row.actorId ? (names.get(row.actorId) ?? null) : null,
    entityLabel:
      row.entityType === "event"
        ? (titles.get(row.entityId) ?? null)
        : row.entityType === "organizer"
          ? (organizerNames.get(row.entityId) ?? null)
          : row.entityType === "user"
            ? (names.get(row.entityId) ?? null)
            : null,
  }));
}
export type AuditEntry = Awaited<ReturnType<typeof withNames>>[number];

/** One page of the log, newest first, for an administrator. */
export async function listAuditLog(
  filters: AuditFilters,
  cursor: KeysetCursor | null,
  locale: Locale,
) {
  await authorize();
  const { db } = await import("@/db");
  const where = await conditions(db, filters);
  if (!where) return { rows: [], next: null };
  const rows = await readPage(db, where, cursor, AUDIT.pageSize + 1);
  const page = await withNames(db, rows.slice(0, AUDIT.pageSize), locale);
  const last = page.at(-1);
  return {
    rows: page,
    next: rows.length > AUDIT.pageSize && last ? { at: last.cursorAt, id: last.id } : null,
  };
}

/** One entry with its metadata, or null. */
export async function getAuditEntry(id: string, locale: Locale) {
  await authorize();
  if (!z.uuid().safeParse(id).success) return null;
  const { db } = await import("@/db");
  const rows = await db.select(entryColumns).from(auditLog).where(eq(auditLog.id, id)).limit(1);
  const [entry] = await withNames(db, rows, locale);
  return entry ?? null;
}

/** The export's size and its batches, for a caller already authorized. */
export async function prepareAuditExport(db: Database, filters: AuditFilters, locale: Locale) {
  const where = await conditions(db, filters);
  if (!where) return { count: 0, batches: (async function* () {})() };
  const candidates = db
    .select({ createdAt: auditLog.createdAt })
    .from(auditLog)
    .where(and(...where))
    .orderBy(desc(auditLog.createdAt))
    .limit(AUDIT.exportMaxRows + 1)
    .as("candidates");
  const [total] = await db
    .select({
      value: sql<number>`count(*)::int`,
      newest: sql<
        string | null
      >`to_char(max(${candidates.createdAt}) at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`,
    })
    .from(candidates);
  const count = total?.value ?? 0;
  // The rows counted now: the export's own entry, written next, is not part of it.
  const conditionsFound = total?.newest
    ? [...where, sql`${auditLog.createdAt} <= ${total.newest}::timestamptz`]
    : where;
  async function* batches() {
    let cursor: KeysetCursor | null = null;
    let read = 0;
    while (read < Math.min(count, AUDIT.exportMaxRows)) {
      const size = Math.min(AUDIT.exportBatchSize, count - read);
      const rows = await readPage(db, conditionsFound, cursor, size);
      if (rows.length === 0) return;
      read += rows.length;
      yield await withNames(db, rows, locale);
      const last = rows.at(-1);
      if (!last || rows.length < size) return;
      cursor = { at: last.cursorAt, id: last.id };
    }
  }
  return { count, batches: batches() };
}

/** Resolves an actor e-mail filter to its id, for the export's own audit entry. */
export async function resolveActorId(db: Database, filters: AuditFilters) {
  if (!filters.actor) return null;
  if ("id" in filters.actor) return filters.actor.id;
  const [account] = await db
    .select({ id: user.id })
    .from(user)
    .where(eq(user.email, filters.actor.email))
    .limit(1);
  return account?.id ?? null;
}

export { authorize as authorizeAuditLog };
