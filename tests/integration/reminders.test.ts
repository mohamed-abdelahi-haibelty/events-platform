import { randomBytes } from "node:crypto";

import { and, eq, like } from "drizzle-orm";
import { v7 } from "uuid";
import { afterAll, beforeEach, describe, expect, inject, test, vi } from "vitest";

import { createTestDatabase } from "../helpers/db";
import { createEvent, createUser } from "../helpers/factories";
import { user } from "@/db/schema/auth";
import { emailOutbox } from "@/db/schema/email";
import { events } from "@/db/schema/events";
import { registrations } from "@/db/schema/registrations";
import { PRIVACY_POLICY_VERSION } from "@/lib/config";

const SECRET = vi.hoisted(() => {
  const secret = "integration-reminders-secret-32-chars";
  process.env.APP_ENV = "test";
  process.env.BETTER_AUTH_SECRET = secret;
  return secret;
});
vi.mock("server-only", () => ({}));
// The router's navigation module needs a Next runtime; paths are built from the keys.
vi.mock("@/lib/i18n/navigation", () => ({
  getPathname: ({
    locale,
    href,
  }: {
    locale: string;
    href: { pathname: string; params: Record<string, string> };
  }) =>
    `/${locale}${href.pathname.replace(/\[(\w+)\]/g, (_, key: string) => href.params[key] ?? "")}`,
}));
const database = createTestDatabase(inject("databaseName"));
vi.mock("@/db", () => ({
  get db() {
    return database.db;
  },
}));
const { enqueueReminders } = await import("@/features/registrations/reminders");
const { turnOffRemindersByLink } = await import("@/features/registrations/reminder-opt-out");
const { signOptOutToken } = await import("@/features/registrations/lib/reminder-opt-out");
const { cancelRegistration } = await import("@/features/registrations/service");
const { notifyEventCancelled } = await import("@/lib/email/event-cancelled");
const { dropQueuedReminders } = await import("@/lib/email/reminder-cleanup");

/** 07:00 in Nouakchott (UTC+0), three calendar days before the event below. */
const D3 = new Date("2026-12-07T07:00:00Z");
const D2 = new Date("2026-12-08T07:00:00Z");
const D1 = new Date("2026-12-09T07:00:00Z");
const STARTS = new Date("2026-12-10T18:00:00Z");

beforeEach(() => database.reset());
afterAll(() => database.close());

function soonEvent(overrides: Partial<typeof events.$inferInsert> = {}) {
  return createEvent(
    database.db,
    {
      status: "published",
      ctaMode: "register",
      startsAt: STARTS,
      endsAt: new Date("2026-12-10T21:00:00Z"),
      venueName: "Palais des congrès",
      latitude: 18.08,
      longitude: -15.97,
      ...overrides,
    },
    {
      translations: [
        { locale: "fr", title: "Forum MauriSup" },
        { locale: "ar", title: "منتدى موريسوب" },
      ],
    },
  );
}

function registrationRow(eventId: string, userId: string | null) {
  return {
    id: v7(),
    eventId,
    userId,
    source: userId ? ("online" as const) : ("walk_in" as const),
    sharedProfile: { first_name: "Prénom", last_name: "Nom" },
    consentPolicyVersion: userId ? PRIVACY_POLICY_VERSION : null,
    consentedAt: userId ? D3 : null,
    cardToken: randomBytes(16).toString("base64url"),
    qrNonce: randomBytes(12).toString("base64url"),
  };
}

async function register(eventId: string, userOverrides: Partial<typeof user.$inferInsert> = {}) {
  const person = await createUser(database.db, { locale: "fr", ...userOverrides });
  const [row] = await database.db
    .insert(registrations)
    .values(registrationRow(eventId, person.id))
    .returning();
  if (!row) throw new Error("Registration fixture was not inserted");
  await database.db.update(events).set({ registeredCount: 1 }).where(eq(events.id, eventId));
  return { user: person, registration: row };
}

const queuedReminders = () =>
  database.db
    .select({
      key: emailOutbox.dedupeKey,
      locale: emailOutbox.locale,
      payload: emailOutbox.payload,
    })
    .from(emailOutbox)
    .where(and(eq(emailOutbox.template, "reminder"), eq(emailOutbox.status, "queued")))
    .orderBy(emailOutbox.dedupeKey);

function tokenOf(payload: unknown): string {
  const url = new URL((payload as { turnOffUrl: string }).turnOffUrl);
  expect(url.pathname).toBe("/api/reminders/off");
  return url.searchParams.get("token") ?? "";
}

describe("the daily reminder step", () => {
  test("queues one D-3 and one D-1 per confirmed registrant, however often it runs", async () => {
    const event = await soonEvent();
    const amina = await register(event.id, { locale: "fr" });
    const sidi = await register(event.id, { locale: "ar" });
    // Opted out, cancelled and walk-in registrations get nothing.
    await register(event.id, { remindersEnabled: false });
    const leaving = await register(event.id);
    await database.db
      .update(registrations)
      .set({ status: "cancelled", cancelledAt: D3 })
      .where(eq(registrations.id, leaving.registration.id));
    await database.db.insert(registrations).values(registrationRow(event.id, null));
    // Neither a cancelled nor an unpublished event is reminded.
    const cancelled = await soonEvent({ status: "cancelled" });
    await register(cancelled.id);
    const draft = await soonEvent({ status: "draft" });
    await register(draft.id);

    expect(await enqueueReminders(database.db, { now: D3 })).toMatchObject({
      events: 1,
      enqueued: 2,
      skipped: 1,
    });
    expect(await enqueueReminders(database.db, { now: D3 })).toMatchObject({ enqueued: 0 });
    // The catch-up day after D-3 finds nothing new.
    expect(await enqueueReminders(database.db, { now: D2 })).toMatchObject({ enqueued: 0 });
    expect(await enqueueReminders(database.db, { now: D1 })).toMatchObject({ enqueued: 2 });
    expect(await enqueueReminders(database.db, { now: D1 })).toMatchObject({ enqueued: 0 });

    const rows = await queuedReminders();
    expect(rows.map((row) => row.key).sort()).toEqual(
      [
        `reminder:d1:${amina.registration.id}`,
        `reminder:d1:${sidi.registration.id}`,
        `reminder:d3:${amina.registration.id}`,
        `reminder:d3:${sidi.registration.id}`,
      ].sort(),
    );
    const arabic = rows.find((row) => row.key === `reminder:d1:${sidi.registration.id}`);
    expect(arabic?.locale).toBe("ar");
    expect(arabic?.payload).toMatchObject({
      kind: "d1",
      eventTitle: "منتدى موريسوب",
      startsAt: STARTS.toISOString(),
      timeZone: "Africa/Nouakchott",
      venue: "Palais des congrès",
      isOnline: false,
      mapUrl: "https://www.google.com/maps/search/?api=1&query=18.08%2C-15.97",
      cardUrl: `http://localhost:3000/ar/cards/${sidi.registration.cardToken}`,
    });
    expect((arabic?.payload as { calendarUrl: string }).calendarUrl).toMatch(
      /\/api\/events\/event-[\w-]+\/ics\?locale=ar$/,
    );
    tokenOf(arabic?.payload);
  });

  test("nothing is queued once the event has started", async () => {
    const event = await soonEvent();
    await register(event.id);
    const started = new Date(STARTS.getTime() + 60_000);
    expect(await enqueueReminders(database.db, { now: started })).toMatchObject({
      events: 0,
      enqueued: 0,
    });
  });

  test("2,000 registrations are read in bounded batches, continued by the next run", async () => {
    const event = await soonEvent();
    const people = Array.from({ length: 2000 }, () => ({
      id: v7(),
      name: "Fixture",
      email: `${v7()}@example.test`,
      locale: "fr" as const,
    }));
    for (let i = 0; i < people.length; i += 1000) {
      await database.db.insert(user).values(people.slice(i, i + 1000));
      await database.db
        .insert(registrations)
        .values(people.slice(i, i + 1000).map((person) => registrationRow(event.id, person.id)));
    }
    const limits = { batchSize: 500, maxRows: 1200 };
    expect(await enqueueReminders(database.db, { now: D3, ...limits })).toMatchObject({
      enqueued: 1200,
      batches: 3,
    });
    expect(await enqueueReminders(database.db, { now: D3, ...limits })).toMatchObject({
      enqueued: 800,
      batches: 2,
    });
    expect(await enqueueReminders(database.db, { now: D3, ...limits })).toMatchObject({
      enqueued: 0,
      batches: 1,
    });
    expect(await queuedReminders()).toHaveLength(2000);
  });
});

describe("removing reminders that no longer apply", () => {
  test("opting out, cancelling a registration or the event removes queued reminders", async () => {
    const event = await soonEvent();
    const other = await soonEvent();
    const optOut = await register(event.id);
    const leaving = await register(event.id);
    const staying = await register(event.id);
    const ofOther = await register(other.id);
    await enqueueReminders(database.db, { now: D3 });
    expect(await queuedReminders()).toHaveLength(4);

    expect(await dropQueuedReminders(database.db, { userId: optOut.user.id })).toBe(1);
    await cancelRegistration(database.db, {
      userId: leaving.user.id,
      registrationId: leaving.registration.id,
      now: D3,
    });
    await database.db.transaction(async (tx) => {
      await tx.update(events).set({ status: "cancelled" }).where(eq(events.id, other.id));
      await notifyEventCancelled(tx, other.id, D3);
    });
    expect((await queuedReminders()).map((row) => row.key)).toEqual([
      `reminder:d3:${staying.registration.id}`,
    ]);
    expect(ofOther).toBeDefined();
  });

  test("the daily step drops queued reminders that stopped applying by any path", async () => {
    const event = await soonEvent();
    const person = await register(event.id);
    await register(event.id);
    await enqueueReminders(database.db, { now: D3 });
    await database.db
      .update(user)
      .set({ remindersEnabled: false })
      .where(eq(user.id, person.user.id));
    expect(await enqueueReminders(database.db, { now: D3 })).toMatchObject({
      dropped: 1,
      enqueued: 0,
    });
    // After the start, the remaining backlog is dropped rather than sent late.
    expect(
      await enqueueReminders(database.db, { now: new Date(STARTS.getTime() + 1) }),
    ).toMatchObject({ dropped: 1 });
    expect(await queuedReminders()).toEqual([]);
  });
});

describe("the turn-off link", () => {
  test("works once without login, for its own user only", async () => {
    const event = await soonEvent();
    const amina = await register(event.id);
    const sidi = await register(event.id);
    await enqueueReminders(database.db, { now: D3 });
    const rows = await queuedReminders();
    const token = tokenOf(rows.find((row) => row.key.endsWith(amina.registration.id))?.payload);

    expect(await turnOffRemindersByLink(database.db, token, D3)).toEqual({
      status: "done",
      locale: "fr",
    });
    const enabled = async (id: string) =>
      (await database.db.select({ on: user.remindersEnabled }).from(user).where(eq(user.id, id)))[0]
        ?.on;
    expect(await enabled(amina.user.id)).toBe(false);
    expect(await enabled(sidi.user.id)).toBe(true);
    expect((await queuedReminders()).map((row) => row.key)).toEqual([
      `reminder:d3:${sidi.registration.id}`,
    ]);

    // Turned back on in the account: replaying the old link changes nothing.
    await database.db
      .update(user)
      .set({ remindersEnabled: true })
      .where(eq(user.id, amina.user.id));
    expect(await turnOffRemindersByLink(database.db, token, D3)).toMatchObject({ status: "used" });
    expect(await enabled(amina.user.id)).toBe(true);

    // Forged (another key), re-addressed to another user, or expired: refused.
    const link = { userId: sidi.user.id, locale: "fr" as const, nonce: "forged-nonce-0001" };
    const expiresAt = new Date(D3.getTime() + 86_400_000);
    const forged = signOptOutToken({ ...link, expiresAt }, "not-the-platform-secret-32-chars");
    const [, signature] = token.split(".");
    const readdressed = `${Buffer.from(
      JSON.stringify({
        u: sidi.user.id,
        l: "fr",
        n: "readdressed-nonce",
        e: expiresAt.getTime() / 1000,
      }),
    ).toString("base64url")}.${signature}`;
    for (const bad of [forged, readdressed, "", "garbage"]) {
      expect(await turnOffRemindersByLink(database.db, bad, D3)).toMatchObject({
        status: "invalid",
      });
    }
    const genuine = signOptOutToken({ ...link, nonce: "genuine-nonce-0001", expiresAt }, SECRET);
    const late = new Date(expiresAt.getTime() + 1);
    expect(await turnOffRemindersByLink(database.db, genuine, late)).toMatchObject({
      status: "invalid",
    });
    expect(await enabled(sidi.user.id)).toBe(true);
    expect(
      await database.db.select().from(emailOutbox).where(like(emailOutbox.dedupeKey, "reminder:%")),
    ).toHaveLength(1);
  });
});
