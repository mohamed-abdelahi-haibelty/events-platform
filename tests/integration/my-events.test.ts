import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, inject, test, vi } from "vitest";

import { emailOutbox } from "@/db/schema/email";
import { events } from "@/db/schema/events";

import { registrations } from "@/db/schema/registrations";
import { EMAIL_PRIORITY, PRIVACY_POLICY_VERSION } from "@/lib/config";

import { createTestDatabase } from "../helpers/db";
import { createEvent, createUser } from "../helpers/factories";

vi.hoisted(() => {
  process.env.APP_ENV = "test";
  process.env.BETTER_AUTH_SECRET = "integration-my-events-secret-32-chars";
});
vi.mock("server-only", () => ({}));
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
const { listMyRegistrations, countMyRegistrations } =
  await import("@/features/registrations/my-events");
const { notifyEventCancelled, queueEventCancelledEmails } =
  await import("@/lib/email/event-cancelled");
const { renderEmail } = await import("@/lib/email/templates");
const { generateCardToken, generateQrNonce } =
  await import("@/features/registrations/lib/card-token");

const db = database.db;
const NOW = new Date("2026-11-11T10:00Z");

beforeEach(() => database.reset());
afterAll(() => database.close());

async function register(
  eventId: string,
  userId: string,
  overrides: Partial<typeof registrations.$inferInsert> = {},
) {
  const [row] = await db
    .insert(registrations)
    .values({
      eventId,
      userId,
      sharedProfile: { first_name: "Aïcha", last_name: "Mint Ahmed" },
      consentPolicyVersion: PRIVACY_POLICY_VERSION,
      consentedAt: NOW,
      cardToken: generateCardToken(),
      qrNonce: generateQrNonce(),
      createdBy: userId,
      ...overrides,
    })
    .returning();
  if (!row) throw new Error("Registration fixture was not inserted");
  return row;
}

const event = (title: string, startsAt: string, endsAt: string, timezone = "Africa/Nouakchott") =>
  createEvent(
    db,
    { status: "published", startsAt: new Date(startsAt), endsAt: new Date(endsAt), timezone },
    { translations: [{ locale: "fr", title }] },
  );

const list = (userId: string, scope: "upcoming" | "past", cursor = null as never, limit?: number) =>
  listMyRegistrations(db, {
    userId,
    scope,
    cursor,
    locale: "fr",
    now: NOW,
    ...(limit ? { limit } : {}),
  });
const titles = (page: Awaited<ReturnType<typeof list>>) =>
  page.items.map((item) => item.event.title);

describe("listMyRegistrations", () => {
  test("returns only the caller's registrations", async () => {
    const [me, other] = await Promise.all([createUser(db), createUser(db)]);
    const mine = await event("Mine", "2026-11-20T10:00Z", "2026-11-20T18:00Z");
    const theirs = await event("Theirs", "2026-11-21T10:00Z", "2026-11-21T18:00Z");
    await register(mine.id, me.id);
    await register(theirs.id, other.id);
    await register(mine.id, other.id);

    const page = await list(me.id, "upcoming");
    expect(titles(page)).toEqual(["Mine"]);
    expect(page.items[0]).toMatchObject({ status: "confirmed", event: { status: "published" } });
    expect(await countMyRegistrations(db, { userId: me.id, now: NOW })).toEqual({
      upcoming: 1,
      past: 0,
    });
  });

  test("an event stays upcoming until the end of its last day in its own time zone", async () => {
    const me = await createUser(db);
    // Both end at 22:30 UTC on 10 Nov: still the 10th in Nouakchott (UTC+0), but already
    // 01:30 on the 11th in Riyadh (UTC+3), whose last day runs until 21:00 UTC on the 11th.
    const nouakchott = await event("Nouakchott", "2026-11-10T19:00Z", "2026-11-10T22:30Z");
    const riyadh = await event("Riyadh", "2026-11-10T19:00Z", "2026-11-10T22:30Z", "Asia/Riyadh");
    await register(nouakchott.id, me.id);
    await register(riyadh.id, me.id);

    expect(titles(await list(me.id, "upcoming"))).toEqual(["Riyadh"]);
    expect(titles(await list(me.id, "past"))).toEqual(["Nouakchott"]);
    const later = await listMyRegistrations(db, {
      userId: me.id,
      scope: "past",
      cursor: null,
      locale: "fr",
      now: new Date("2026-11-11T21:00Z"),
    });
    expect(titles(later).sort()).toEqual(["Nouakchott", "Riyadh"]);
  });

  test("upcoming soonest first, past latest first, with keyset pages", async () => {
    const me = await createUser(db);
    for (const [title, day] of [
      ["U3", "2026-11-25"],
      ["U1", "2026-11-15"],
      ["U2", "2026-11-20"],
      ["P1", "2026-10-01"],
      ["P2", "2026-10-15"],
    ] as const) {
      const created = await event(title, `${day}T10:00Z`, `${day}T12:00Z`);
      await register(created.id, me.id);
    }

    const first = await list(me.id, "upcoming", null as never, 2);
    expect(titles(first)).toEqual(["U1", "U2"]);
    expect(first.nextCursor).not.toBeNull();
    const second = await list(me.id, "upcoming", first.nextCursor as never, 2);
    expect(titles(second)).toEqual(["U3"]);
    expect(second.nextCursor).toBeNull();
    expect(titles(await list(me.id, "past"))).toEqual(["P2", "P1"]);
  });

  test("a cancelled registration is neither counted nor listed among the events to attend", async () => {
    const me = await createUser(db);
    const kept = await event("Kept", "2026-11-20T10:00Z", "2026-11-20T18:00Z");
    const left = await event("Left", "2026-11-15T10:00Z", "2026-11-15T18:00Z");
    await register(kept.id, me.id);
    await register(left.id, me.id, { status: "cancelled", cancelledAt: NOW });

    expect(titles(await list(me.id, "upcoming"))).toEqual(["Kept"]);
    const cancelled = await listMyRegistrations(db, {
      userId: me.id,
      scope: "upcoming",
      status: "cancelled",
      cursor: null,
      locale: "fr",
      now: NOW,
    });
    expect(titles(cancelled)).toEqual(["Left"]);
    expect(await countMyRegistrations(db, { userId: me.id, now: NOW })).toEqual({
      upcoming: 1,
      past: 0,
    });
  });

  test("a re-registration lists the event once, with the current registration", async () => {
    const me = await createUser(db);
    const created = await event("Again", "2026-11-20T10:00Z", "2026-11-20T18:00Z");
    await register(created.id, me.id, {
      status: "cancelled",
      cancelledAt: NOW,
      createdAt: new Date("2026-11-01T00:00Z"),
    });
    const current = await register(created.id, me.id);

    const page = await list(me.id, "upcoming");
    expect(page.items.map((item) => [item.registrationId, item.status])).toEqual([
      [current.id, "confirmed"],
    ]);
    expect((await countMyRegistrations(db, { userId: me.id, now: NOW })).upcoming).toBe(1);
  });
});

describe("notifyEventCancelled", () => {
  async function cancelledEvent() {
    const created = await createEvent(
      db,
      {
        status: "published",
        startsAt: new Date("2026-11-20T10:00Z"),
        endsAt: new Date("2026-11-20T18:00Z"),
      },
      {
        translations: [
          { locale: "fr", title: "Nuit des sciences" },
          { locale: "ar", title: "ليلة العلوم" },
        ],
      },
    );
    await db.update(events).set({ status: "cancelled" }).where(eq(events.id, created.id));
    return created;
  }

  test("queues exactly one email per confirmed registration, and none on a second call", async () => {
    const created = await cancelledEvent();
    const other = await event("Other", "2026-11-21T10:00Z", "2026-11-21T18:00Z");
    const [fr, ar, gone] = await Promise.all([
      createUser(db, { locale: "fr" }),
      createUser(db, { locale: "ar" }),
      createUser(db),
    ]);
    const first = await register(created.id, fr.id);
    const second = await register(created.id, ar.id);
    await register(created.id, gone.id, { status: "cancelled", cancelledAt: NOW });
    await register(other.id, fr.id);

    const queued = await db.transaction((tx) => notifyEventCancelled(tx, created.id, NOW));
    expect(queued).toEqual({ queued: 2 });
    expect(await db.transaction((tx) => notifyEventCancelled(tx, created.id, NOW))).toEqual({
      queued: 0,
    });
    expect(await queueEventCancelledEmails(db, { now: NOW, limit: 100 })).toEqual({ queued: 0 });

    const rows = await db
      .select()
      .from(emailOutbox)
      .where(eq(emailOutbox.template, "event-cancelled"));
    expect(
      rows.map((row) => [row.dedupeKey, row.toAddress, row.locale, row.priority]).sort(),
    ).toEqual(
      [
        [`event-cancelled:${first.id}`, fr.email, "fr", EMAIL_PRIORITY.bulk],
        [`event-cancelled:${second.id}`, ar.email, "ar", EMAIL_PRIORITY.bulk],
      ].sort(),
    );
    const arabic = rows.find((row) => row.locale === "ar");
    expect(arabic?.payload).toMatchObject({
      eventTitle: "ليلة العلوم",
      timeZone: "Africa/Nouakchott",
    });
    for (const row of rows) {
      const rendered = await renderEmail("event-cancelled", row.payload, row.locale as "fr");
      expect(rendered.subject).toContain(row.locale === "ar" ? "ليلة العلوم" : "Nuit des sciences");
    }
  });

  test("the daily job queues the remainder in bounded batches, never after the event", async () => {
    const created = await cancelledEvent();
    const people = await Promise.all(Array.from({ length: 3 }, () => createUser(db)));
    for (const person of people) await register(created.id, person.id);

    expect(await queueEventCancelledEmails(db, { now: NOW, limit: 2 })).toEqual({ queued: 2 });
    expect(
      await queueEventCancelledEmails(db, { now: new Date("2026-11-20T18:00Z"), limit: 2 }),
    ).toEqual({ queued: 0 });
    expect(await queueEventCancelledEmails(db, { now: NOW, limit: 2 })).toEqual({ queued: 1 });
  });

  test("a published event's registrants are not told anything", async () => {
    const created = await event("Still on", "2026-11-20T10:00Z", "2026-11-20T18:00Z");
    await register(created.id, (await createUser(db)).id);
    expect(await db.transaction((tx) => notifyEventCancelled(tx, created.id, NOW))).toEqual({
      queued: 0,
    });
  });
});
