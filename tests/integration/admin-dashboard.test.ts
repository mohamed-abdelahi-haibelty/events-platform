import { eq } from "drizzle-orm";
import { v7 } from "uuid";
import type * as SessionModule from "@/lib/authz/session";
import { afterAll, beforeEach, describe, expect, inject, test, vi } from "vitest";

import { checkInDuplicates, checkIns } from "@/db/schema/checkins";
import { dataRequests } from "@/db/schema/data-requests";
import { emailDailyUsage, emailOutbox } from "@/db/schema/email";
import { eventDays, events } from "@/db/schema/events";
import { optionRequests } from "@/db/schema/options";
import { registrations } from "@/db/schema/registrations";
import { cities } from "@/db/schema/taxonomy";
import { averageAttendanceRate } from "@/features/admin/lib/attendance-rate";
import { recordCronRun } from "@/lib/cron/last-run";
import { PRIVACY_POLICY_VERSION } from "@/lib/config";

import { createTestDatabase } from "../helpers/db";
import { createEvent, createOrganizer, createUser } from "../helpers/factories";

const state = vi.hoisted(() => {
  process.env.APP_ENV = "test";
  process.env.BETTER_AUTH_SECRET = "integration-admin-dashboard-secret-32ch";
  return { userId: "", role: "user" as "user" | "admin" };
});
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ cacheTag: () => undefined, cacheLife: () => undefined }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ cookie: "hec.session_token=fixture" }),
}));
vi.mock("@/lib/auth/server", () => ({ auth: {} }));
vi.mock("@/lib/authz/session", async (original) => ({
  ...(await original<typeof SessionModule>()),
  readSession: async () =>
    state.userId
      ? { ok: true, value: { userId: state.userId, role: state.role } }
      : { ok: false, code: "UNAUTHENTICATED" },
}));
const database = createTestDatabase(inject("databaseName"));
vi.mock("@/db", () => ({
  get db() {
    return database.db;
  },
}));

const { computeDashboardStats, getAdminDashboard } =
  await import("@/features/admin/dashboard-queries");

const db = database.db;
const NOW = new Date("2026-11-21T12:00:00Z");
const RECENT = new Date("2026-11-18T10:00:00Z"); // inside the 7-day period
const OLD = new Date("2026-09-01T10:00:00Z"); // outside it
let adminId: string;
let ownerId: string;
let tokenSeq = 0;

beforeEach(async () => {
  await database.reset();
  Object.assign(state, { userId: "", role: "user" });
  adminId = (await createUser(db, { role: "admin", createdAt: OLD })).id;
  ownerId = (await createUser(db, { createdAt: OLD, profileCompletedAt: OLD })).id;
});
afterAll(() => database.close());

async function register(eventId: string, extra: Partial<typeof registrations.$inferInsert> = {}) {
  const seq = ++tokenSeq;
  const userId = (await createUser(db, { createdAt: OLD })).id;
  const [row] = await db
    .insert(registrations)
    .values({
      eventId,
      userId,
      sharedProfile: { first_name: "Aïcha", last_name: "Mint Ahmed" },
      consentPolicyVersion: PRIVACY_POLICY_VERSION,
      consentedAt: RECENT,
      cardToken: `dash-card-${seq}`.padEnd(22, "x"),
      qrNonce: `dash-nonce-${seq}`,
      createdAt: RECENT,
      ...extra,
    })
    .returning();
  if (!row) throw new Error("registration not inserted");
  return row;
}

async function checkInto(eventId: string, registrationId: string, extra = {}) {
  const [day] = await db
    .select({ id: eventDays.id })
    .from(eventDays)
    .where(eq(eventDays.eventId, eventId));
  const [row] = await db
    .insert(checkIns)
    .values({
      registrationId,
      eventDayId: day?.id ?? "",
      method: "qr",
      checkedInBy: ownerId,
      checkedInAt: RECENT,
      clientUuid: v7(),
      ...extra,
    })
    .returning();
  if (!row) throw new Error("check-in not inserted");
  return { ...row, dayId: day?.id ?? "" };
}

async function seedPlatform() {
  const organizer = await createOrganizer(db, { ownerUserId: ownerId });
  await createOrganizer(db, {
    status: "pending",
    ownerUserId: (await createUser(db, { createdAt: OLD })).id,
  });
  const [city] = await db
    .insert(cities)
    .values({ slug: "atar", nameFr: "Atar", nameAr: "أطار", nameEn: "Atar" })
    .returning({ id: cities.id });
  const ended = (title: string, cityId: string | null = null) =>
    createEvent(
      db,
      {
        organizerId: organizer.id,
        createdBy: ownerId,
        status: "published",
        publishedAt: RECENT,
        cityId,
        startsAt: new Date("2026-11-19T09:00Z"),
        endsAt: new Date("2026-11-19T17:00Z"),
      },
      { translations: [{ locale: "fr", title }] },
    );
  // Ended, with attendance: 4 confirmed, 2 present (one of them twice), 1 cancelled.
  const forum = await ended("Forum des métiers", city?.id ?? null);
  const forumRegs = await Promise.all([1, 2, 3, 4].map(() => register(forum.id)));
  await register(forum.id, { status: "cancelled", cancelledAt: RECENT });
  const [a, b] = forumRegs;
  if (!a || !b) throw new Error("fixtures");
  const first = await checkInto(forum.id, a.id);
  await checkInto(forum.id, b.id);
  await checkInto(forum.id, a.id, { removedAt: RECENT, removedBy: ownerId }); // undone: not counted
  await db.insert(checkInDuplicates).values({
    winningCheckInId: first.id,
    registrationId: a.id,
    eventDayId: first.dayId,
    method: "qr",
    checkedInBy: ownerId,
    checkedInAt: RECENT,
    receivedAt: RECENT,
    clientUuid: v7(),
  });
  // Ended, no attendance recorded: excluded from the rate.
  const talk = await ended("Conférence sans scan");
  await Promise.all([1, 2].map(() => register(talk.id)));
  // Upcoming, published long ago; registrations made before the period.
  const upcoming = await createEvent(
    db,
    {
      organizerId: organizer.id,
      createdBy: ownerId,
      status: "published",
      publishedAt: OLD,
      startsAt: new Date("2026-12-05T09:00Z"),
      endsAt: new Date("2026-12-05T17:00Z"),
    },
    { translations: [{ locale: "fr", title: "Salon à venir" }] },
  );
  await Promise.all([1, 2, 3].map(() => register(upcoming.id, { createdAt: OLD })));
  await createEvent(db, { organizerId: organizer.id, createdBy: ownerId, status: "submitted" });
  await createEvent(db, { organizerId: organizer.id, createdBy: ownerId, status: "draft" });
  // A new participant inside the period.
  await createUser(db, { createdAt: RECENT, profileCompletedAt: RECENT });

  await db.insert(emailDailyUsage).values({ day: "2026-11-21", sentCount: 17 });
  await db.insert(emailOutbox).values({
    toAddress: "someone@example.test",
    template: "otp",
    payload: {},
    locale: "fr",
    priority: 1,
    dedupeKey: "dashboard-queued",
    createdAt: new Date("2026-11-21T11:15:00Z"),
  });
  await db.insert(optionRequests).values({
    eventId: upcoming.id,
    option: "qr_scan",
    status: "active",
    quoteAmount: 1_500_000,
    quoteCurrency: "MRU",
    invoiceNumber: "HEC-2026-0001",
    paymentDate: "2026-11-10",
    requestedBy: ownerId,
  });
  await db.insert(dataRequests).values([
    { userId: ownerId, kind: "access", dueAt: new Date("2026-11-20T00:00Z") },
    { userId: ownerId, kind: "deletion", dueAt: new Date("2026-12-20T00:00Z") },
  ]);
  await recordCronRun(db, {
    at: "2026-11-21T05:00:12.000Z",
    ok: false,
    durationMs: 4200,
    steps: 16,
    failed: ["reminders"],
  });
  return { forum, upcoming };
}

describe("dashboard aggregates", () => {
  test("equal the hand-computed values of a seeded platform (7 days)", async () => {
    const { forum } = await seedPlatform();
    const stats = await computeDashboardStats(db, "7", NOW, "fr");

    expect(stats.events).toEqual({
      byStatus: { published: 3, submitted: 1, draft: 1 },
      upcoming: 1,
      past: 2,
      publishedInPeriod: 2,
    });
    // Completed profiles: the owner and the new participant (registrant fixtures have none).
    expect(stats.accounts).toEqual({
      participants: 2,
      newInPeriod: 1,
      organizersApproved: 1,
      organizersPending: 1,
    });
    expect(stats.registrations).toEqual({ confirmed: 6, cancelled: 1 });
    // Forum: 2 present / 4 confirmed; the talk recorded no attendance.
    expect(stats.attendance).toEqual({ checkIns: 2, rate: 0.5, events: 1 });
    expect(stats.topEvents).toEqual([
      { eventId: forum.id, title: "Forum des métiers", count: 4 },
      expect.objectContaining({ title: "Conférence sans scan", count: 2 }),
    ]);
    expect(stats.breakdowns.city).toEqual({
      items: [
        { key: "none", name: null, count: 2 },
        { key: expect.any(String), name: "Atar", count: 1 },
      ],
      other: 0,
    });
    expect(stats.trends.registrationsPerDay).toHaveLength(8);
    expect(stats.trends.registrationsPerDay.find((d) => d.date === "2026-11-18")?.count).toBe(7);
    expect(stats.trends.accountsPerDay.find((d) => d.date === "2026-11-18")?.count).toBe(1);
    expect(stats.trends.publishedPerWeek.find((w) => w.date === "2026-11-16")?.count).toBe(2);
    expect(stats.operations).toEqual({
      emailSentToday: 17,
      emailQueued: 1,
      oldestQueuedMinutes: 45,
      optionsActive: 1,
      duplicateScans: 1,
      lastCronRun: expect.objectContaining({ steps: 16, failed: ["reminders"] }),
    });
    expect(stats.dataRequestsOverdue).toBe(1);
  });

  test("weights ended events equally and counts each confirmed attendee once", async () => {
    const { forum, upcoming } = await seedPlatform();
    const [reg] = await db
      .select({ id: registrations.id })
      .from(registrations)
      .where(eq(registrations.eventId, upcoming.id))
      .limit(1);
    if (!reg) throw new Error("Missing registration");
    await db
      .update(events)
      .set({ startsAt: forum.startsAt, endsAt: forum.endsAt })
      .where(eq(events.id, upcoming.id));
    await checkInto(upcoming.id, reg.id);
    const { attendance } = await computeDashboardStats(db, "7", NOW, "fr");
    expect(attendance).toEqual({
      checkIns: 3,
      ...averageAttendanceRate([
        { present: 2, confirmed: 4 },
        { present: 1, confirmed: 3 },
      ]),
    });
  });

  test("the all-time period counts everything", async () => {
    await seedPlatform();
    const stats = await computeDashboardStats(db, "all", NOW, "fr");
    expect(stats.registrations).toEqual({ confirmed: 9, cancelled: 1 });
    expect(stats.events.publishedInPeriod).toBe(3);
    expect(stats.accounts.newInPeriod).toBeGreaterThan(10);
    expect(stats.trends.registrationsPerDay).toHaveLength(91);
  });
});

describe("dashboard access", () => {
  test("only administrators can read the overview", async () => {
    await expect(getAdminDashboard("30", "fr")).rejects.toMatchObject({
      code: "UNAUTHENTICATED",
    });
    Object.assign(state, { userId: ownerId, role: "user" });
    await expect(getAdminDashboard("30", "fr")).rejects.toMatchObject({ code: "FORBIDDEN" });
    Object.assign(state, { userId: adminId, role: "admin" });
    await expect(getAdminDashboard("30", "fr")).resolves.toMatchObject({
      stats: { period: "30" },
      queues: expect.any(Array),
    });
  });
});
