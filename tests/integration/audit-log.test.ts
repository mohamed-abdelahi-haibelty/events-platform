import { eq, sql } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, expect, inject, test, vi } from "vitest";

import { auditLog } from "@/db/schema/audit";
import { parseAuditFilters } from "@/features/audit/lib/filters";
import { AUDIT } from "@/lib/config";

import { createTestDatabase } from "../helpers/db";

const state = vi.hoisted(() => ({ admin: false }));
vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ connection: async () => undefined }));
vi.mock("next-intl/server", () => ({ getTranslations: async () => (key: string) => key }));
vi.mock("@/lib/authz", () => ({
  requireAdmin: async () =>
    state.admin ? { ok: true, value: { userId: actorId } } : { ok: false, code: "FORBIDDEN" },
}));
const database = createTestDatabase(inject("databaseName"));
vi.mock("@/db", () => ({
  get db() {
    return database.db;
  },
}));

const db = database.db;
const actorId = randomUUID();
const entityId = randomUUID();
const { listAuditLog, getAuditEntry } = await import("@/features/audit/queries");
const { purgeExpiredAuditEntries } = await import("@/features/audit/retention");
const { GET } = await import("@/app/api/admin/audit-log/export/route");

beforeEach(async () => {
  await database.reset();
  state.admin = false;
});
afterAll(() => database.close());

function entry(action: string) {
  return { action, actorId, actorRole: "admin", entityType: "user", entityId, metadata: {} };
}

test("ordinary writes cannot change or delete entries; retention removes only expired entries", async () => {
  const [fresh, expired] = await db
    .insert(auditLog)
    .values([
      entry("user.suspended"),
      { ...entry("user.reactivated"), createdAt: sql`now() - interval '3 years'` },
    ])
    .returning({ id: auditLog.id });
  if (!fresh || !expired) throw new Error("Missing audit fixtures");

  await expect(
    db
      .update(auditLog)
      .set({ metadata: { count: 3 } })
      .where(eq(auditLog.id, fresh.id)),
  ).rejects.toMatchObject({ cause: { code: "42501" } });
  for (const { id } of [fresh, expired]) {
    await expect(db.delete(auditLog).where(eq(auditLog.id, id))).rejects.toMatchObject({
      cause: { code: "42501" },
    });
  }
  await expect(db.execute(sql`truncate table public.audit_log`)).rejects.toMatchObject({
    cause: { code: "42501" },
  });
  await expect(purgeExpiredAuditEntries(db)).resolves.toEqual({ deleted: 1 });
  await expect(db.select({ id: auditLog.id }).from(auditLog)).resolves.toEqual([fresh]);
});

test("retention restores the caller's setting inside a transaction", async () => {
  await db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('events.audit_retention', 'off', true)`);
    await tx.execute(sql`select public.purge_expired_audit_entries()`);

    const result = await tx.execute(
      sql`select current_setting('events.audit_retention') as setting`,
    );
    expect(result.rows).toEqual([{ setting: "off" }]);
  });
});

test("viewer, detail and CSV deny non-admins", async () => {
  await expect(listAuditLog({}, null, "fr")).rejects.toMatchObject({ code: "FORBIDDEN" });
  await expect(getAuditEntry(entityId, "fr")).rejects.toMatchObject({ code: "FORBIDDEN" });
  const response = await GET(new Request("http://localhost/api/admin/audit-log/export"));
  expect(response.status).toBe(403);
  expect(await db.select().from(auditLog)).toEqual([]);
});

test("filters compose, keyset pages stay disjoint and CSV logs its own filtered export", async () => {
  state.admin = true;
  const at = sql`'2026-11-21 16:00:00.123456+00'::timestamptz`;
  await db.insert(auditLog).values([
    ...Array.from({ length: AUDIT.pageSize + 1 }, () => ({
      ...entry("registrants.exported"),
      createdAt: at,
    })),
    { ...entry("check_in.manual"), createdAt: at },
    { ...entry("account.admin_promoted"), createdAt: at },
    { ...entry("registrants.exported"), entityId: randomUUID(), createdAt: at },
    { ...entry("registrants.exported"), createdAt: new Date("2026-11-20T16:00Z") },
  ]);
  const query = {
    family: "exports",
    actor: actorId,
    entityType: "user",
    entity: entityId,
    from: "2026-11-21",
    to: "2026-11-21",
  };
  const filters = parseAuditFilters(query);
  const first = await listAuditLog(filters, null, "fr");
  expect(first.rows).toHaveLength(AUDIT.pageSize);
  expect(first.next?.at).toBe("2026-11-21T16:00:00.123456Z");
  const second = await listAuditLog(filters, first.next, "fr");
  const again = await listAuditLog(filters, second.previous, "fr", true);
  expect(again.rows.map(({ id }) => id)).toEqual(first.rows.map(({ id }) => id));
  expect(again.previous).toBeNull();
  expect(again.next).toEqual(first.next);
  expect(second.rows).toHaveLength(1);
  expect(new Set([...first.rows, ...second.rows].map(({ id }) => id)).size).toBe(
    AUDIT.pageSize + 1,
  );
  await expect(listAuditLog({ family: "manual_validations" }, null, "fr")).resolves.toMatchObject({
    rows: [{ action: "check_in.manual" }],
  });
  await expect(listAuditLog({ family: "role_changes" }, null, "fr")).resolves.toMatchObject({
    rows: [{ action: "account.admin_promoted" }],
  });

  const url = new URL("http://localhost/api/admin/audit-log/export");
  url.search = new URLSearchParams(query).toString();
  const response = await GET(new Request(url));
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  const csv = await response.text();
  expect(csv.match(/registrants\.exported/g)).toHaveLength(AUDIT.pageSize + 1);
  expect(csv).not.toContain("audit_log.exported");
  const rows = await db
    .select({ metadata: auditLog.metadata })
    .from(auditLog)
    .where(eq(auditLog.action, "audit_log.exported"));
  expect(rows).toEqual([
    { metadata: { count: AUDIT.pageSize + 1, format: "csv", filters: query } },
  ]);
});

test("an actor or an item is found by name, and the other actions are a filter", async () => {
  const { createOrganizer, createUser } = await import("../helpers/factories");
  const ahmed = await createUser(db, { firstName: "Ahmed", lastName: "Salem" });
  const pod = await createOrganizer(db, { name: "Comedy Pod" });
  await db.insert(auditLog).values([
    {
      ...entry("organizer.suspended"),
      actorId: ahmed.id,
      entityType: "organizer",
      entityId: pod.id,
    },
    { ...entry("taxonomy.updated"), entityType: "city", entityId: randomUUID() },
    entry("account.suspended"),
  ]);
  state.admin = true;
  const actions = async (params: Record<string, string>) =>
    (await listAuditLog(parseAuditFilters(params), null, "fr")).rows.map((row) => row.action);
  expect(await actions({ actor: "ahmed sal" })).toEqual(["organizer.suspended"]);
  expect(await actions({ entity: "comedy" })).toEqual(["organizer.suspended"]);
  expect(await actions({ family: "other" })).toEqual(["taxonomy.updated"]);
  expect(await actions({ actor: "Nobody Here" })).toEqual([]);

  // The export applies the name search but records only that one was made, never the text.
  const url = new URL("http://localhost/api/admin/audit-log/export");
  url.search = new URLSearchParams({ actor: "ahmed sal", locale: "fr" }).toString();
  const response = await GET(new Request(url));
  expect(response.status).toBe(200);
  expect(await response.text()).toContain("organizer.suspended");
  const [exported] = await db
    .select({ metadata: auditLog.metadata })
    .from(auditLog)
    .where(eq(auditLog.action, "audit_log.exported"));
  expect(exported?.metadata).toEqual({ count: 1, format: "csv", filters: { search: true } });
});
