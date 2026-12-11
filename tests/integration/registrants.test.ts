import { strFromU8, unzipSync } from "fflate";
import { eq, sql } from "drizzle-orm";
import type * as AuditModule from "@/lib/audit";
import type * as SessionModule from "@/lib/authz/session";
import { afterAll, beforeEach, describe, expect, inject, test, vi } from "vitest";

import { auditLog } from "@/db/schema/audit";
import { checkIns } from "@/db/schema/checkins";
import { eventDays } from "@/db/schema/events";
import { user } from "@/db/schema/auth";
import { eventQuestions } from "@/db/schema/questions";
import { registrations } from "@/db/schema/registrations";
import { PRIVACY_POLICY_VERSION, REGISTRANTS } from "@/lib/config";
import type { KeysetCursor } from "@/lib/keyset-cursor";

import { createTestDatabase } from "../helpers/db";
import { createEvent, createOrganizer, createUser } from "../helpers/factories";

const state = vi.hoisted(() => {
  process.env.APP_ENV = "test";
  process.env.BETTER_AUTH_SECRET = "integration-registrants-secret-32-chars";
  return { userId: "", role: "user" as "user" | "admin", failAudit: false };
});
const spies = vi.hoisted(() => ({ trackServer: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({
  connection: async () => undefined,
  after: (task: () => unknown) => task(),
}));
vi.mock("next-intl/server", () => ({
  getTranslations: async () => (key: string) => `[${key}]`,
}));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ cookie: "hec.session_token=fixture" }),
}));
// The event dashboard reads the report's cached aggregates.
vi.mock("next/cache", () => ({
  cacheTag: () => undefined,
  cacheLife: () => undefined,
  updateTag: () => undefined,
  revalidateTag: () => undefined,
}));
vi.mock("@/lib/auth/server", () => ({ auth: {} }));
vi.mock("@/lib/analytics/server", () => ({ trackServer: spies.trackServer }));
vi.mock("@/lib/i18n/navigation", () => ({ getPathname: () => "/" }));
vi.mock("@/lib/authz/session", async (original) => ({
  ...(await original<typeof SessionModule>()),
  readSession: async () =>
    state.userId
      ? { ok: true, value: { userId: state.userId, role: state.role } }
      : { ok: false, code: "UNAUTHENTICATED" },
}));
vi.mock("@/lib/audit", async (original) => {
  const actual = await original<typeof AuditModule>();
  return {
    ...actual,
    writeAudit: async (...args: Parameters<typeof actual.writeAudit>) => {
      if (state.failAudit) throw new Error("audit store unavailable");
      return actual.writeAudit(...args);
    },
  };
});
const database = createTestDatabase(inject("databaseName"));
vi.mock("@/db", () => ({
  get db() {
    return database.db;
  },
}));
const { getEventOverview, getRegistrantsView, listRegistrants } =
  await import("@/features/registrations/registrants");
const { parseRegistrantFilters } = await import("@/features/registrations/lib/registrants");
const { GET } = await import("@/app/api/organizer/events/[id]/registrants/export/route");

const db = database.db;
let ownerId: string;
let eventId: string;
let tokenSeq = 0;

beforeEach(async () => {
  await database.reset();
  vi.clearAllMocks();
  state.failAudit = false;
  state.role = "user";
  const organizer = await createOrganizer(db);
  ownerId = organizer.ownerUserId;
  state.userId = ownerId;
  eventId = (
    await createEvent(db, {
      organizerId: organizer.id,
      status: "published",
      timezone: "Africa/Nouakchott",
      capacity: 100,
    })
  ).id;
});
afterAll(() => database.close());

async function register(overrides: Partial<typeof registrations.$inferInsert> = {}) {
  const userId = overrides.userId ?? (await createUser(db)).id;
  tokenSeq += 1;
  const [row] = await db
    .insert(registrations)
    .values({
      eventId,
      userId,
      sharedProfile: { first_name: "Aïcha", last_name: "Mint Ahmed" },
      consentPolicyVersion: PRIVACY_POLICY_VERSION,
      consentedAt: new Date("2026-11-10T10:00Z"),
      cardToken: `card-token-${tokenSeq}-${userId.slice(-8)}`.padEnd(22, "x").slice(0, 22),
      qrNonce: `nonce-${tokenSeq}`,
      ...overrides,
    })
    .returning();
  if (!row) throw new Error("registration not inserted");
  return row;
}

function view(raw: Record<string, string> = {}) {
  return getRegistrantsView({
    eventId,
    filters: parseRegistrantFilters(raw),
    cursor: null,
    locale: "fr",
  });
}

function exportUrl(query: Record<string, string>) {
  return new Request(
    `https://example.test/api/organizer/events/${eventId}/registrants/export?${new URLSearchParams(query)}`,
  );
}
const exportFile = (query: Record<string, string>) =>
  GET(exportUrl(query), { params: Promise.resolve({ id: eventId }) });

async function readText(response: Response) {
  return new TextDecoder("utf-8", { ignoreBOM: true }).decode(await response.arrayBuffer());
}
const auditRows = () =>
  db.select().from(auditLog).where(eq(auditLog.action, "registrants.exported"));

describe("the projection", () => {
  test("never contains a profile field the event did not ask for", async () => {
    const participant = await createUser(db, {
      firstName: "Aïcha",
      lastName: "Mint Ahmed",
      phone: "+22236001122",
      birthDate: "1999-04-12",
    });
    await register({ userId: participant.id });

    const result = await view();
    expect(result?.event.title).toBe("Événement exemple");
    expect(result?.page.rows).toHaveLength(1);
    expect(Object.keys(result?.page.rows[0]?.sharedProfile ?? {}).sort()).toEqual([
      "first_name",
      "last_name",
    ]);
    expect(result?.columns.map((column) => column.key)).not.toContain("profile:phone");

    for (const format of ["csv", "xlsx"]) {
      const response = await exportFile({ format, locale: "fr" });
      expect(response.status).toBe(200);
      const bytes = new Uint8Array(await response.arrayBuffer());
      const text =
        format === "csv"
          ? new TextDecoder().decode(bytes)
          : strFromU8(unzipSync(bytes)["xl/worksheets/sheet1.xml"] ?? new Uint8Array());
      expect(text).toContain("Aïcha Mint Ahmed");
      expect(text).not.toContain("36001122");
      expect(text).not.toContain("1999-04-12");
    }
  });

  test("the dashboard lists the latest confirmed registrants with only what they shared", async () => {
    const at = (time: string) => new Date(`2026-11-10T${time}:00Z`);
    // The account has a phone, but this registration did not share it.
    const withPhone = await createUser(db, { phone: "+22236001122" });
    await register({ userId: withPhone.id, createdAt: at("08:00") });
    await register({
      sharedProfile: { first_name: "Sidi", last_name: "Ould Cheikh", phone: "+22245009988" },
      createdAt: at("09:00"),
    });
    await register({
      sharedProfile: { first_name: "Khadija", last_name: "Sy" },
      createdAt: at("10:00"),
    });
    await register({
      sharedProfile: { first_name: "Mariem", last_name: "Ba" },
      status: "cancelled",
      cancelledAt: at("12:00"),
      createdAt: at("11:00"),
    });
    await register({
      sharedProfile: { first_name: "Oumar", last_name: "Diallo" },
      createdAt: at("07:00"),
    });

    const overview = await getEventOverview(eventId, "fr");
    expect(REGISTRANTS.overviewRecentRows).toBe(3);
    // Newest first, confirmed only, at most three.
    expect(overview?.recent.map((row) => row.firstName)).toEqual(["Khadija", "Sidi", "Aïcha"]);
    expect(overview?.recent.map((row) => row.phone)).toEqual([null, "+22245009988", null]);
    expect(Object.keys(overview?.recent[0] ?? {}).sort()).toEqual([
      "createdAt",
      "firstName",
      "id",
      "lastName",
      "phone",
    ]);
    // The chart counts confirmed registrations by day (event time zone).
    expect(overview?.report?.byDay).toEqual([{ date: "2026-11-10", count: 4 }]);
  });

  test("shows the snapshot taken at registration after the profile changes", async () => {
    const participant = await createUser(db, { phone: "+22236001122" });
    await db.insert(eventQuestions).values({
      eventId,
      position: 0,
      kind: "profile",
      profileField: "phone",
    });
    await register({
      userId: participant.id,
      sharedProfile: { first_name: "Aïcha", last_name: "Mint Ahmed", phone: "+22236001122" },
    });
    await db
      .update(user)
      .set({ firstName: "Changed", lastName: "Name", phone: "+22299999999" })
      .where(eq(user.id, participant.id));

    const [row] = (await view())?.page.rows ?? [];
    expect(row?.sharedProfile).toEqual({
      first_name: "Aïcha",
      last_name: "Mint Ahmed",
      phone: "+22236001122",
    });
    const csv = await readText(await exportFile({ format: "csv" }));
    expect(csv).toContain("'+22236001122");
    expect(csv).not.toContain("Changed");
  });
});

describe("authorization", () => {
  type Actor = { role: "user" | "admin"; id: () => Promise<string> };
  const actors: Record<string, Actor> = {
    "another organizer": {
      role: "user",
      id: async () => (await createOrganizer(db)).ownerUserId,
    },
    "an administrator": {
      role: "admin",
      id: async () => (await createUser(db, { role: "admin" })).id,
    },
    "a participant of the event": {
      role: "user",
      id: async () => (await createUser(db)).id,
    },
    "an anonymous caller": { role: "user", id: async () => "" },
  };
  test.each(Object.keys(actors))("%s is refused the list and the export", async (name) => {
    const actor = actors[name];
    if (!actor) throw new Error(name);
    const id = await actor.id();
    await register(name === "a participant of the event" ? { userId: id } : {});
    state.userId = id;
    state.role = actor.role;
    expect(await view()).toBeNull();
    for (const format of ["csv", "xlsx"]) {
      const response = await exportFile({ format });
      expect(response.status).toBe(403);
      expect(response.headers.get("Content-Disposition")).toBeNull();
    }
    expect(await auditRows()).toHaveLength(0);
  });

  test("an administrator gets no registrants of the platform's own added events", async () => {
    const admin = await createUser(db, { role: "admin" });
    eventId = (await createEvent(db, { organizerId: null, status: "published" })).id;
    await register();
    state.userId = admin.id;
    state.role = "admin";
    expect(await view()).toBeNull();
    expect((await exportFile({ format: "csv" })).status).toBe(403);
  });
});

describe("exports", () => {
  test("write exactly one audit row with the actor, event, format, count and filters", async () => {
    await register();
    await register({ sharedProfile: { first_name: "Omar", last_name: "Ba" } });
    await register({ status: "cancelled", cancelledAt: new Date("2026-11-11T10:00Z") });

    const response = await exportFile({
      format: "xlsx",
      status: "confirmed",
      q: "a",
      locale: "ar",
    });
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toContain("spreadsheetml");
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    expect(response.headers.get("Content-Disposition")).toMatch(
      /^attachment; filename="event-[\w-]+-\d{4}-\d{2}-\d{2}\.xlsx"$/,
    );
    const sheet = strFromU8(
      unzipSync(new Uint8Array(await response.arrayBuffer()))["xl/worksheets/sheet1.xml"] ??
        new Uint8Array(),
    );
    expect(sheet.match(/<row /g)).toHaveLength(3);
    expect(sheet).toContain('rightToLeft="1"');

    const rows = await auditRows();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      actorId: ownerId,
      actorRole: "user",
      entityType: "event",
      entityId: eventId,
      metadata: { count: 2, format: "xlsx", filters: { status: "confirmed", search: true } },
    });
    expect(spies.trackServer).toHaveBeenCalledWith(null, "registrants_exported", {
      format: "xlsx",
      rows: "1-50",
    });
  });

  test("produce no file when the audit row cannot be written", async () => {
    await register();
    state.failAudit = true;
    await expect(exportFile({ format: "csv" })).rejects.toThrow("audit store unavailable");
    expect(await auditRows()).toHaveLength(0);
    expect(spies.trackServer).not.toHaveBeenCalled();
  });

  test("escape formulas and keep Arabic text readable in CSV", async () => {
    const [question] = await db
      .insert(eventQuestions)
      .values({ eventId, position: 0, kind: "short_text", label: { fr: "Commentaire" } })
      .returning();
    await register({
      sharedProfile: { first_name: '=HYPERLINK("x")', last_name: "عائشة" },
      answers: { [question?.id ?? ""]: "@SUM(1)" },
    });
    const csv = await readText(await exportFile({ format: "csv" }));
    expect(csv.startsWith("﻿")).toBe(true);
    expect(csv).toContain(`"'=HYPERLINK(""x"") عائشة"`);
    expect(csv).toContain("'@SUM(1)");
    expect(csv).toContain("Commentaire");
  });

  test("refuse more rows than the export limit, before any audit row", async () => {
    const limits = REGISTRANTS as { exportMaxRows: number };
    const max = limits.exportMaxRows;
    limits.exportMaxRows = 1;
    try {
      await register();
      await register();
      const response = await exportFile({ format: "csv" });
      expect(response.status).toBe(413);
      expect(await auditRows()).toHaveLength(0);
    } finally {
      limits.exportMaxRows = max;
    }
  });

  test("stream 5,000 rows in bounded chunks within time and memory bounds", async () => {
    await db.execute(sql`
      insert into ${registrations}
        (id, event_id, user_id, source, shared_profile, card_token, qr_nonce, created_at)
      select gen_random_uuid(), ${eventId}::uuid, null, 'walk_in',
        jsonb_build_object('first_name', 'Participant', 'last_name', 'N' || n, 'phone', '+2223600' || lpad(n::text, 4, '0')),
        'bulk-card-' || lpad(n::text, 12, '0'), 'nonce-' || n,
        timestamptz '2026-11-01 00:00Z' + n * interval '1 second'
      from generate_series(1, 5000) as n`);
    const started = performance.now();
    const heapBefore = process.memoryUsage().heapUsed;
    let peak = heapBefore;
    let chunks = 0;
    let bytes = 0;
    const response = await exportFile({ format: "xlsx" });
    const reader = (response.body ?? new ReadableStream<Uint8Array>()).getReader();
    for (let read = await reader.read(); !read.done; read = await reader.read()) {
      const chunk = read.value;
      chunks += 1;
      bytes += chunk.length;
      peak = Math.max(peak, process.memoryUsage().heapUsed);
    }
    expect(chunks).toBeGreaterThan(5);
    expect(bytes).toBeGreaterThan(10_000);
    expect(performance.now() - started).toBeLessThan(15_000);
    expect(peak - heapBefore).toBeLessThan(96 * 1024 * 1024);
    expect((await auditRows())[0]?.metadata).toMatchObject({ count: 5000 });
  }, 30_000);
});

describe("filters, search and pagination", () => {
  test("status, source, date range, a choice answer and name or phone search", async () => {
    const options = [
      { id: "0196a000-0000-7000-8000-00000000000a", label: { fr: "Instagram" } },
      { id: "0196a000-0000-7000-8000-00000000000b", label: { fr: "Un ami" } },
    ];
    const [single, multiple] = await db
      .insert(eventQuestions)
      .values([
        { eventId, position: 0, kind: "single_choice", label: { fr: "Connu par" }, options },
        { eventId, position: 1, kind: "multiple_choice", label: { fr: "Langues" }, options },
      ])
      .returning();
    const [a, b] = options.map((option) => option.id);
    await register({
      sharedProfile: { first_name: "Sara", last_name: "Harbi", phone: "+22236001234" },
      answers: { [single?.id ?? ""]: a ?? "", [multiple?.id ?? ""]: [a ?? "", b ?? ""] },
      createdAt: new Date("2026-11-01T23:30Z"),
    });
    await register({
      sharedProfile: { first_name: "Omar", last_name: "Qahtani" },
      answers: { [single?.id ?? ""]: b ?? "" },
      status: "cancelled",
      cancelledAt: new Date("2026-11-05T10:00Z"),
      createdAt: new Date("2026-11-03T10:00Z"),
    });
    await register({
      userId: null,
      source: "walk_in",
      consentPolicyVersion: null,
      consentedAt: null,
      sharedProfile: { first_name: "Nora", last_name: "Dosari" },
      createdAt: new Date("2026-11-04T10:00Z"),
    });
    const names = async (raw: Record<string, string>) =>
      ((await view(raw))?.page.rows ?? []).map((row) => row.sharedProfile.first_name);

    expect(await names({})).toEqual(["Nora", "Omar", "Sara"]);
    expect(await names({ status: "cancelled" })).toEqual(["Omar"]);
    expect(await names({ source: "walk_in" })).toEqual(["Nora"]);
    expect(await names({ from: "2026-11-02", to: "2026-11-03" })).toEqual(["Omar"]);
    expect(await names({ question: single?.id ?? "", option: b ?? "" })).toEqual(["Omar"]);
    expect(await names({ question: multiple?.id ?? "", option: b ?? "" })).toEqual(["Sara"]);
    expect(await names({ q: "qaht" })).toEqual(["Omar"]);
    expect(await names({ q: "36 00 12" })).toEqual(["Sara"]);
    expect(await names({ q: "100%" })).toEqual([]);
    expect((await view({ status: "confirmed" }))?.matching).toBe(2);
    expect((await view())?.summary).toEqual({
      confirmed: 2,
      cancelled: 1,
      present: 0,
      remaining: 98,
    });
  });

  test("keyset pages never repeat or skip rows, even within one millisecond", async () => {
    const at = new Date("2026-11-02T10:00:00.123Z");
    for (let index = 0; index < 7; index += 1) {
      await register({ sharedProfile: { first_name: `P${index}`, last_name: "X" }, createdAt: at });
    }
    const seen: string[] = [];
    let cursor: KeysetCursor | null = null;
    for (let pageNumber = 0; pageNumber < 5; pageNumber += 1) {
      const page = await listRegistrants(db, {
        eventId,
        filters: {},
        timeZone: "UTC",
        locale: "fr",
        cursor,
        limit: 3,
      });
      seen.push(...page.rows.map((row) => row.id));
      cursor = page.nextCursor;
      if (!cursor) break;
    }
    expect(seen).toHaveLength(7);
    expect(new Set(seen).size).toBe(7);
  });

  test("a previous page returns the same rows, in the same order, as on the way forward", async () => {
    const at = new Date("2026-11-02T10:00:00.123Z");
    for (let index = 0; index < 7; index += 1) {
      await register({ sharedProfile: { first_name: `P${index}`, last_name: "X" }, createdAt: at });
    }
    const list = (position: { cursor?: KeysetCursor | null; before?: KeysetCursor | null }) =>
      listRegistrants(db, {
        eventId,
        filters: {},
        timeZone: "UTC",
        locale: "fr",
        cursor: position.cursor ?? null,
        before: position.before ?? null,
        limit: 3,
      });
    const first = await list({});
    expect(first.previousCursor).toBeNull();
    const second = await list({ cursor: first.nextCursor });
    const third = await list({ cursor: second.nextCursor });
    expect(third.nextCursor).toBeNull();
    const back = await list({ before: third.previousCursor });
    expect(back.rows.map((row) => row.id)).toEqual(second.rows.map((row) => row.id));
    expect(back.nextCursor).toEqual(second.nextCursor);
    const start = await list({ before: back.previousCursor });
    expect(start.rows.map((row) => row.id)).toEqual(first.rows.map((row) => row.id));
    expect(start.previousCursor).toBeNull();
  });

  test("oldest first reverses the list and pages the same way", async () => {
    for (let index = 0; index < 4; index += 1) {
      await register({
        sharedProfile: { first_name: `P${index}`, last_name: "X" },
        createdAt: new Date(`2026-11-0${index + 1}T10:00Z`),
      });
    }
    const list = (cursor: KeysetCursor | null) =>
      listRegistrants(db, {
        eventId,
        filters: {},
        timeZone: "UTC",
        locale: "fr",
        cursor,
        order: "oldest",
        limit: 3,
      });
    const first = await list(null);
    const second = await list(first.nextCursor);
    expect([...first.rows, ...second.rows].map((row) => row.sharedProfile.first_name)).toEqual([
      "P0",
      "P1",
      "P2",
      "P3",
    ]);
  });

  test("present counts confirmed registrants with a live check-in, once each", async () => {
    const [day] = await db.select().from(eventDays).where(eq(eventDays.eventId, eventId));
    if (!day) throw new Error("event day missing");
    const here = await register();
    const removed = await register();
    await register();
    const checkIn = (registrationId: string, removedAt: Date | null) =>
      db.insert(checkIns).values({
        registrationId,
        eventDayId: day.id,
        method: "manual",
        checkedInBy: ownerId,
        checkedInAt: new Date("2026-11-20T10:00Z"),
        clientUuid: crypto.randomUUID(),
        removedAt,
        removedBy: removedAt ? ownerId : null,
      });
    await checkIn(here.id, null);
    await checkIn(removed.id, new Date("2026-11-20T10:05Z"));
    expect((await view())?.summary).toMatchObject({ confirmed: 3, present: 1 });
  });
});
