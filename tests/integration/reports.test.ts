import { strFromU8, unzipSync } from "fflate";
import { eq } from "drizzle-orm";
import type * as SessionModule from "@/lib/authz/session";
import { afterAll, beforeEach, describe, expect, inject, test, vi } from "vitest";
import { v7 } from "uuid";

import { auditLog } from "@/db/schema/audit";
import { checkInDuplicates, checkIns } from "@/db/schema/checkins";
import { emailOutbox } from "@/db/schema/email";
import { eventDays } from "@/db/schema/events";
import { eventQuestions } from "@/db/schema/questions";
import { registrations } from "@/db/schema/registrations";
import { cities } from "@/db/schema/taxonomy";
import { PRIVACY_POLICY_VERSION } from "@/lib/config";

import { createTestDatabase } from "../helpers/db";
import { createEvent, createOrganizer, createUser } from "../helpers/factories";

const state = vi.hoisted(() => {
  process.env.APP_ENV = "test";
  process.env.BETTER_AUTH_SECRET = "integration-reports-secret-32-chars!!";
  return { userId: "" };
});
const spies = vi.hoisted(() => ({ trackServer: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ cacheTag: () => undefined, cacheLife: () => undefined }));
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
vi.mock("@/lib/auth/server", () => ({ auth: {} }));
vi.mock("@/lib/analytics/server", () => ({ trackServer: spies.trackServer }));
vi.mock("@/lib/i18n/navigation", () => ({ getPathname: () => "/" }));
vi.mock("@/lib/authz/session", async (original) => ({
  ...(await original<typeof SessionModule>()),
  readSession: async () =>
    state.userId
      ? { ok: true, value: { userId: state.userId, role: "user" } }
      : { ok: false, code: "UNAUTHENTICATED" },
}));
const database = createTestDatabase(inject("databaseName"));
vi.mock("@/db", () => ({
  get db() {
    return database.db;
  },
}));
const { getReport } = await import("@/features/reports/queries");
const { GET } = await import("@/app/api/organizer/events/[id]/report/export/route");
const { logReportPrintAction } = await import("@/features/reports/actions");
const { queueReportReadyEmails } = await import("@/features/reports/ready");

const db = database.db;
const TZ = "Asia/Dubai"; // UTC+4, no daylight saving: a check-in at 21:30 UTC is 01:30 local.
let ownerId: string;
let organizerId: string;
let eventId: string;
let days: { id: string; dayDate: string }[];
let seq = 0;

/** A two-day event (20–21 Nov, Dubai time). */
async function seedEvent(qrEnabled: boolean) {
  const event = await createEvent(db, {
    organizerId,
    status: "published",
    timezone: TZ,
    qrEnabled,
    startsAt: new Date("2026-11-20T05:00Z"),
    endsAt: new Date("2026-11-21T14:00Z"),
  });
  eventId = event.id;
  days = await db
    .select({ id: eventDays.id, dayDate: eventDays.dayDate })
    .from(eventDays)
    .where(eq(eventDays.eventId, eventId))
    .orderBy(eventDays.dayDate);
}

beforeEach(async () => {
  await database.reset();
  vi.clearAllMocks();
  const organizer = await createOrganizer(db, { name: "Forum des études" });
  ownerId = organizer.ownerUserId;
  organizerId = organizer.id;
  state.userId = ownerId;
});
afterAll(() => database.close());

async function register(overrides: Partial<typeof registrations.$inferInsert> = {}) {
  seq += 1;
  const walkIn = overrides.source === "walk_in";
  const userId = walkIn ? null : (overrides.userId ?? (await createUser(db)).id);
  const [row] = await db
    .insert(registrations)
    .values({
      eventId,
      userId,
      sharedProfile: { first_name: "Aïcha", last_name: "Mint Ahmed" },
      consentPolicyVersion: walkIn ? null : PRIVACY_POLICY_VERSION,
      consentedAt: walkIn ? null : new Date("2026-11-10T10:00Z"),
      cardToken: `report-token-${seq}`.padEnd(22, "x").slice(0, 22),
      qrNonce: `nonce-${seq}`,
      ...overrides,
    })
    .returning();
  if (!row) throw new Error("registration not inserted");
  return row;
}

async function checkIn(
  registrationId: string,
  dayIndex: number,
  at: string,
  method: "qr" | "manual" | "walk_in",
  removed = false,
) {
  const day = days[dayIndex];
  if (!day) throw new Error("missing day");
  const [row] = await db
    .insert(checkIns)
    .values({
      registrationId,
      eventDayId: day.id,
      method,
      checkedInBy: ownerId,
      checkedInAt: new Date(at),
      clientUuid: v7(),
      ...(removed ? { removedAt: new Date(at), removedBy: ownerId } : {}),
    })
    .returning();
  if (!row) throw new Error("check-in not inserted");
  return row;
}

/**
 * Four confirmed registrations (one walk-in), one cancelled. Day 1: r1 (QR), r2
 * (manual), r3 removed, the cancelled one checked in. Day 2: r1 (QR, after local
 * midnight), r4 (walk-in). One duplicate scan for r1 on day 1.
 */
async function seedScenario() {
  const [city] = await db
    .insert(cities)
    .values({ slug: "nouakchott", nameFr: "Nouakchott", nameAr: "نواكشوط", nameEn: "Nouakchott" })
    .returning();
  if (!city) throw new Error("city not inserted");
  const level = v7();
  const programmes = v7();
  const removedQuestion = v7();
  await db.insert(eventQuestions).values([
    { eventId, position: 0, kind: "profile", profileField: "city" },
    { eventId, position: 1, kind: "profile", profileField: "birth_date" },
    {
      id: level,
      eventId,
      position: 2,
      kind: "single_choice",
      label: { fr: "Niveau" },
      options: [
        { id: "l1", label: { fr: "Licence" } },
        { id: "m1", label: { fr: "Master" } },
      ],
    },
    {
      id: programmes,
      eventId,
      position: 3,
      kind: "multiple_choice",
      label: { fr: "Filières" },
      options: [
        { id: "x", label: { fr: "Informatique" } },
        { id: "y", label: { fr: "Droit" } },
      ],
    },
    {
      id: removedQuestion,
      eventId,
      position: 4,
      kind: "single_choice",
      label: { fr: "Ancienne question" },
      options: [{ id: "o", label: { fr: "Oui" } }],
      archivedAt: new Date("2026-11-12T00:00Z"),
    },
    {
      eventId,
      position: 5,
      kind: "single_choice",
      label: { fr: "Question retirée sans réponse" },
      options: [{ id: "n", label: { fr: "Non" } }],
      archivedAt: new Date("2026-11-12T00:00Z"),
    },
  ]);
  const profile = (extra: Record<string, string> = {}) => ({
    first_name: "Aïcha",
    last_name: "Mint Ahmed",
    ...extra,
  });
  const r1 = await register({
    sharedProfile: profile({ city: city.id, birth_date: "2000-01-01" }),
    answers: { [level]: "l1", [programmes]: ["x", "y"], [removedQuestion]: "o" },
    createdAt: new Date("2026-11-10T21:00Z"), // 11 Nov in Dubai
  });
  const r2 = await register({
    sharedProfile: profile({ city: city.id }),
    answers: { [level]: "m1", [programmes]: ["x"] },
    createdAt: new Date("2026-11-11T08:00Z"),
  });
  const r3 = await register({
    answers: { [level]: "m1" },
    createdAt: new Date("2026-11-13T08:00Z"),
  });
  const r4 = await register({
    source: "walk_in",
    createdAt: new Date("2026-11-21T08:00Z"),
  });
  const cancelled = await register({
    status: "cancelled",
    cancelledAt: new Date("2026-11-15T08:00Z"),
    answers: { [level]: "l1" },
    createdAt: new Date("2026-11-12T08:00Z"),
  });
  const first = await checkIn(r1.id, 0, "2026-11-20T06:10Z", "qr");
  await checkIn(r2.id, 0, "2026-11-20T06:40Z", "manual");
  await checkIn(r3.id, 0, "2026-11-20T07:00Z", "manual", true);
  await checkIn(cancelled.id, 0, "2026-11-20T07:05Z", "manual");
  await checkIn(r1.id, 1, "2026-11-20T21:30Z", "qr");
  await checkIn(r4.id, 1, "2026-11-21T08:00Z", "walk_in");
  const day = days[0];
  if (!day) throw new Error("missing day");
  await db.insert(checkInDuplicates).values({
    winningCheckInId: first.id,
    registrationId: r1.id,
    eventDayId: day.id,
    method: "qr",
    checkedInBy: ownerId,
    checkedInAt: new Date("2026-11-20T06:11Z"),
    receivedAt: new Date("2026-11-20T06:12Z"),
    clientUuid: v7(),
  });
  return { level, programmes, removedQuestion };
}

const exportFile = () =>
  GET(new Request(`https://example.test/api/organizer/events/${eventId}/report/export?locale=fr`), {
    params: Promise.resolve({ id: eventId }),
  });
async function workbookOf(response: Response) {
  return unzipSync(new Uint8Array(await response.arrayBuffer()));
}
const auditRows = () => db.select().from(auditLog).where(eq(auditLog.action, "report.exported"));

describe("the report of a paid event", () => {
  test("aggregate queries match the scenario: cancelled and duplicates never count", async () => {
    await seedEvent(true);
    const ids = await seedScenario();
    const view = await getReport(eventId, "fr");
    if (!view) throw new Error("no report");
    const { report } = view;
    expect(view.paid).toBe(true);
    expect(report.totals).toEqual({ confirmed: 4, cancelled: 1, online: 3, walkIn: 1 });
    // Confirmed registrations by local day, gaps filled.
    expect(report.byDay[0]).toEqual({ date: "2026-11-11", count: 2 });
    expect(report.byDay.find((day) => day.date === "2026-11-13")?.count).toBe(1);
    expect(report.byDay.at(-1)).toEqual({ date: "2026-11-21", count: 1 });
    expect(report.byDay.reduce((sum, day) => sum + day.count, 0)).toBe(4);

    const [level, programmes, removed, ...others] = report.questions;
    expect(others).toEqual([]);
    expect(level).toMatchObject({ questionId: ids.level, respondents: 3 });
    expect(level?.options.map((option) => [option.label, option.count])).toEqual([
      ["Licence", 1],
      ["Master", 2],
    ]);
    expect(programmes?.options.map((option) => option.count)).toEqual([2, 1]);
    expect(programmes?.respondents).toBe(2);
    expect(removed).toMatchObject({ questionId: ids.removedQuestion, archived: true });
    expect(report.cities).toEqual({
      items: [{ name: "Nouakchott", count: 2 }],
      other: 0,
      notShared: 2,
    });
    expect(report.ages?.bands.find((band) => band.band === "25to34")?.count).toBe(1);
    expect(report.ages?.notShared).toBe(3);

    const attendance = report.attendance;
    expect(attendance?.summary.unique).toBe(3);
    expect(attendance?.summary.rate).toBe(0.75);
    expect(attendance?.summary.days.map((day) => [day.date, day.present])).toEqual([
      ["2026-11-20", 2],
      ["2026-11-21", 2],
    ]);
    expect(attendance?.methods).toEqual({ qr: 2, manual: 1, walk_in: 1 });
    expect(attendance?.duplicates).toBe(1);
    // Hours are wall-clock time in the event's zone: 06:10 UTC is 10:10 in Dubai.
    expect(attendance?.hourly[0]?.hours).toEqual([
      { hour: "2026-11-20T10", label: "10:00", count: 2 },
    ]);
    const second = attendance?.hourly[1]?.hours ?? [];
    expect(second[0]).toEqual({ hour: "2026-11-21T01", label: "01:00", count: 1 });
    expect(second.at(-1)).toEqual({ hour: "2026-11-21T12", label: "12:00", count: 1 });
  });

  test("the Excel export has the four sheets and writes an audit row", async () => {
    await seedEvent(true);
    await seedScenario();
    const response = await exportFile();
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    const files = await workbookOf(response);
    expect(Object.keys(files)).toContain("xl/worksheets/sheet4.xml");
    const hourly = strFromU8(files["xl/worksheets/sheet4.xml"] ?? new Uint8Array());
    expect(hourly).toContain("2026-11-21");
    expect(hourly).toContain("01:00");
    expect(await auditRows()).toMatchObject([
      { actorId: ownerId, entityId: eventId, metadata: { format: "xlsx" } },
    ]);
    expect(spies.trackServer).toHaveBeenCalledWith(null, "report_exported", { format: "xlsx" });
  });

  test("saving as PDF is logged the same way", async () => {
    await seedEvent(true);
    expect((await logReportPrintAction({ eventId }, "fr")).ok).toBe(true);
    expect(await auditRows()).toMatchObject([{ actorId: ownerId, metadata: { format: "pdf" } }]);
  });
});

describe("the report of a free event", () => {
  test("contains no attendance analytics, in the view or the export", async () => {
    await seedEvent(false);
    await seedScenario();
    const view = await getReport(eventId, "fr");
    expect(view?.paid).toBe(false);
    expect(view?.report.attendance).toBeNull();
    expect(view?.report.totals.confirmed).toBe(4);
    const files = await workbookOf(await exportFile());
    expect(Object.keys(files).filter((path) => path.startsWith("xl/worksheets/"))).toEqual([
      "xl/worksheets/sheet1.xml",
      "xl/worksheets/sheet2.xml",
    ]);
    const summary = strFromU8(files["xl/worksheets/sheet1.xml"] ?? new Uint8Array());
    expect(summary).not.toContain("[attendance.");
  });
});

describe("access", () => {
  test("another organizer is refused the report, the export and the print log", async () => {
    await seedEvent(true);
    state.userId = (await createOrganizer(db)).ownerUserId;
    expect(await getReport(eventId, "fr")).toBeNull();
    expect((await exportFile()).status).toBe(403);
    expect((await logReportPrintAction({ eventId }, "fr")).ok).toBe(false);
    expect(await auditRows()).toEqual([]);
  });
});

describe("report-ready email", () => {
  test("is queued once, the day after the event ends, with the headline numbers", async () => {
    await seedEvent(true);
    await seedScenario();
    // Day of the event (local): not yet.
    expect(await queueReportReadyEmails(db, { now: new Date("2026-11-21T15:00Z") })).toEqual({
      events: 0,
      enqueued: 0,
    });
    // Next local day.
    expect(await queueReportReadyEmails(db, { now: new Date("2026-11-22T08:00Z") })).toEqual({
      events: 1,
      enqueued: 1,
    });
    expect(await queueReportReadyEmails(db, { now: new Date("2026-11-22T09:00Z") })).toEqual({
      events: 0,
      enqueued: 0,
    });
    const [email] = await db.select().from(emailOutbox);
    expect(email).toMatchObject({
      template: "report-ready",
      dedupeKey: `report-ready:${eventId}`,
      payload: { eventId, registered: 4, present: 3 },
    });
  });

  test("a free event reports registrations only; a long-past event is not mailed", async () => {
    await seedEvent(false);
    await register();
    await queueReportReadyEmails(db, { now: new Date("2026-11-22T08:00Z") });
    const [email] = await db.select().from(emailOutbox);
    expect(email?.payload).toMatchObject({ registered: 1, present: null });

    await db.delete(emailOutbox);
    expect(await queueReportReadyEmails(db, { now: new Date("2026-11-30T08:00Z") })).toMatchObject({
      enqueued: 0,
    });
  });
});
