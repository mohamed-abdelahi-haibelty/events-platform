import { randomBytes } from "node:crypto";

import { eq } from "drizzle-orm";
import { v7 } from "uuid";
import { afterAll, beforeEach, describe, expect, inject, test, vi } from "vitest";

import { createTestDatabase } from "../helpers/db";
import { createEvent, createOrganizer, createUser } from "../helpers/factories";
import { eventStaff } from "@/db/schema/event-staff";
import {
  notificationPreferences,
  notifications,
  pushOutbox,
  pushSubscriptions,
} from "@/db/schema/notifications";
import { registrations } from "@/db/schema/registrations";
import { PRIVACY_POLICY_VERSION } from "@/lib/config";
import type { PushSendResult, PushTransport } from "@/lib/push/send";

vi.hoisted(() => {
  process.env.APP_ENV = "test";
  process.env.BETTER_AUTH_SECRET = "integration-push-secret-32-characters";
});
vi.mock("server-only", () => ({}));
vi.mock("@/lib/analytics/server", () => ({ trackServer: () => false }));
vi.mock("@/lib/i18n/navigation", () => ({
  getPathname: ({
    locale,
    href,
  }: {
    locale: string;
    href: string | { pathname: string; params: Record<string, string> };
  }) =>
    typeof href === "string"
      ? `/${locale}${href}`
      : `/${locale}${href.pathname.replace(/\[(\w+)\]/g, (_, key: string) => href.params[key] ?? "")}`,
}));
const database = createTestDatabase(inject("databaseName"));
vi.mock("@/db", () => ({
  get db() {
    return database.db;
  },
}));
const { enqueueDayNotifications } = await import("@/features/notifications/daily");
const { enqueueRegistrationDigests } = await import("@/features/notifications/registration-digest");
const { drainPushOutbox } = await import("@/lib/push/outbox");
const { notifyEventCancelledPush, notifyEventChanged } = await import("@/lib/push/event-notices");

/** 08:30 in Nouakchott (UTC+0) on the day of the event below: outside quiet hours. */
const MORNING = new Date("2026-12-10T08:30:00Z");
const STARTS = new Date("2026-12-10T18:00:00Z");

beforeEach(() => database.reset());
afterAll(() => database.close());

function todayEvent() {
  return createEvent(
    database.db,
    {
      status: "published",
      ctaMode: "register",
      startsAt: STARTS,
      endsAt: new Date("2026-12-10T21:00:00Z"),
      venueName: "Palais des congrès",
    },
    { translations: [{ locale: "fr", title: "Forum MauriSup" }] },
  );
}

async function register(
  eventId: string,
  person: { name: string; phone?: string; firstName: string; lastName: string },
) {
  const account = await createUser(database.db, {
    locale: "fr",
    name: person.name,
    ...(person.phone ? { phone: person.phone } : {}),
  });
  const [row] = await database.db
    .insert(registrations)
    .values({
      id: v7(),
      eventId,
      userId: account.id,
      source: "online",
      sharedProfile: { first_name: person.firstName, last_name: person.lastName },
      consentPolicyVersion: PRIVACY_POLICY_VERSION,
      consentedAt: MORNING,
      cardToken: randomBytes(16).toString("base64url"),
      qrNonce: randomBytes(12).toString("base64url"),
    })
    .returning();
  if (!row) throw new Error("Registration fixture was not inserted");
  return { user: account, registration: row };
}

async function subscribe(userId: string, endpoint = `https://push.example/${v7()}`) {
  const [row] = await database.db
    .insert(pushSubscriptions)
    .values({
      userId,
      endpoint,
      p256dh: "p".repeat(87),
      auth: "a".repeat(22),
      userAgentLabel: "Chrome · Android",
      locale: "fr",
      timeZone: "Africa/Nouakchott",
    })
    .returning();
  if (!row) throw new Error("Subscription fixture was not inserted");
  return row;
}

/** A `card_updated` push: already sent at `sentAt`, or queued when null. */
async function cardPush(userId: string, key: string, sentAt: Date | null) {
  const [entry] = await database.db
    .insert(notifications)
    .values({
      userId,
      category: "card_updated",
      title: "T",
      body: "B",
      url: "/fr",
      tag: "t",
      dedupeKey: key,
    })
    .returning();
  if (!entry) throw new Error("Notification fixture was not inserted");
  await database.db.insert(pushOutbox).values({
    notificationId: entry.id,
    userId,
    category: "card_updated",
    priority: 4,
    expiresAt: STARTS,
    status: sentAt ? "sent" : "queued",
    sentAt,
    // Due from the test's morning, whatever today's real clock says.
    sendAfter: sentAt ?? MORNING,
  });
}

function recordingTransport(result: PushSendResult = { status: "sent" }) {
  const sent: { endpoint: string; payload: string }[] = [];
  const transport: PushTransport = async (target, payload) => {
    sent.push({ endpoint: target.endpoint, payload });
    return result;
  };
  return { sent, transport };
}

describe("participant push notifications", () => {
  test("one in-app row per user and event, one push per subscribed user, never twice", async () => {
    const event = await todayEvent();
    const subscribed = await register(event.id, {
      name: "Aïcha Diallo",
      firstName: "Aïcha",
      lastName: "Diallo",
    });
    const emailOnly = await register(event.id, {
      name: "Moussa Ba",
      firstName: "Moussa",
      lastName: "Ba",
    });
    await subscribe(subscribed.user.id);

    for (let run = 0; run < 2; run += 1)
      await enqueueDayNotifications(database.db, { now: MORNING });

    const inApp = await database.db
      .select({ userId: notifications.userId, category: notifications.category })
      .from(notifications);
    expect(inApp).toHaveLength(2);
    expect(new Set(inApp.map((row) => row.userId))).toEqual(
      new Set([subscribed.user.id, emailOnly.user.id]),
    );
    expect(inApp.every((row) => row.category === "event_day")).toBe(true);
    const queued = await database.db.select().from(pushOutbox);
    expect(queued).toHaveLength(1);
    expect(queued[0]?.userId).toBe(subscribed.user.id);

    const { sent, transport } = recordingTransport();
    const first = await drainPushOutbox({ limit: 50, now: MORNING, transport });
    const second = await drainPushOutbox({ limit: 50, now: MORNING, transport });
    expect(first.sent).toBe(1);
    expect(second.processed).toBe(0);
    expect(sent).toHaveLength(1);
    const payload = JSON.parse(sent[0]?.payload ?? "{}") as Record<string, unknown>;
    expect(payload).toMatchObject({
      title: "C’est aujourd’hui : Forum MauriSup",
      tag: `event-${event.id}`,
    });
    expect((payload.actions as { action: string }[]).map((entry) => entry.action)).toEqual([
      "card",
      "directions",
    ]);
  });

  test("a category turned off writes neither the in-app row nor a push", async () => {
    const event = await todayEvent();
    const person = await register(event.id, { name: "A B", firstName: "A", lastName: "B" });
    await subscribe(person.user.id);
    await database.db
      .insert(notificationPreferences)
      .values({ userId: person.user.id, eventDay: false });
    await enqueueDayNotifications(database.db, { now: MORNING });
    expect(await database.db.select().from(notifications)).toHaveLength(0);
    expect(await database.db.select().from(pushOutbox)).toHaveLength(0);
  });

  test("a 410 from the push service revokes the subscription", async () => {
    const event = await todayEvent();
    const person = await register(event.id, { name: "A B", firstName: "A", lastName: "B" });
    const device = await subscribe(person.user.id);
    await enqueueDayNotifications(database.db, { now: MORNING });
    const { transport } = recordingTransport({ status: "gone" });
    const summary = await drainPushOutbox({ limit: 50, now: MORNING, transport });
    expect(summary.revoked).toBe(1);
    const [row] = await database.db
      .select({ revokedAt: pushSubscriptions.revokedAt })
      .from(pushSubscriptions)
      .where(eq(pushSubscriptions.id, device.id));
    expect(row?.revokedAt).toEqual(MORNING);
    // With no device left, nothing more is attempted for it.
    const [outbox] = await database.db.select({ status: pushOutbox.status }).from(pushOutbox);
    expect(outbox?.status).toBe("failed");
  });

  test("payloads never carry an email, a phone number or another participant's name", async () => {
    const event = await todayEvent();
    const me = await register(event.id, {
      name: "Aïcha Diallo",
      phone: "+22233334444",
      firstName: "Aïcha",
      lastName: "Diallo",
    });
    const other = await register(event.id, {
      name: "Zeinab Mint Ahmed",
      phone: "+22244445555",
      firstName: "Zeinab",
      lastName: "Mint Ahmed",
    });
    await subscribe(me.user.id);
    await subscribe(other.user.id);
    await enqueueDayNotifications(database.db, { now: MORNING });
    await database.db.transaction((tx) =>
      notifyEventChanged(tx, {
        eventId: event.id,
        changes: ["dates", "venue"],
        previousStartsAt: new Date("2026-12-10T17:00:00Z"),
        now: MORNING,
      }),
    );
    const { sent, transport } = recordingTransport();
    await drainPushOutbox({ limit: 50, now: MORNING, transport });
    const inApp = await database.db.select().from(notifications);
    const texts = [
      ...sent.map((entry) => entry.payload),
      ...inApp.map((row) => JSON.stringify(row)),
    ];
    expect(sent.length).toBeGreaterThanOrEqual(4);
    for (const text of texts) {
      for (const person of [me, other]) {
        expect(text).not.toContain(person.user.email);
        expect(text).not.toContain("+2223333");
        expect(text).not.toContain("+2224444");
        expect(text).not.toContain("Diallo");
        expect(text).not.toContain("Zeinab");
      }
    }
    const changed = inApp.find((row) => row.category === "event_changed");
    expect(changed?.body).toBe(
      "Commence à 18:00 au lieu de 17:00. Nouveau lieu : Palais des congrès.",
    );
  });

  test("quiet hours delay the push to their end; the cap stops a fourth, not a change", async () => {
    const event = await todayEvent();
    const person = await register(event.id, { name: "A B", firstName: "A", lastName: "B" });
    await subscribe(person.user.id);
    const night = new Date("2026-12-10T06:00:00Z");
    await enqueueDayNotifications(database.db, { now: night });
    const { sent, transport } = recordingTransport();
    const delayed = await drainPushOutbox({ limit: 50, now: night, transport });
    expect(delayed.delayed).toBe(1);
    expect(sent).toHaveLength(0);
    const [row] = await database.db.select({ sendAfter: pushOutbox.sendAfter }).from(pushOutbox);
    expect(row?.sendAfter).toEqual(new Date("2026-12-10T08:00:00Z"));

    // Three capped pushes already went out today (the event-day one and two more).
    await database.db
      .update(pushOutbox)
      .set({ status: "sent", sentAt: new Date("2026-12-10T08:00:00Z") })
      .where(eq(pushOutbox.userId, person.user.id));
    await cardPush(person.user.id, "sent-1", new Date("2026-12-10T08:05:00Z"));
    await cardPush(person.user.id, "sent-2", new Date("2026-12-10T08:06:00Z"));
    await cardPush(person.user.id, "fourth", null);
    await database.db.transaction((tx) =>
      notifyEventChanged(tx, {
        eventId: event.id,
        changes: ["venue"],
        previousStartsAt: STARTS,
        now: MORNING,
      }),
    );
    const capped = await drainPushOutbox({ limit: 50, now: MORNING, transport });
    expect(capped).toMatchObject({ sent: 1, skipped: 1 });
    expect(JSON.parse(sent[0]?.payload ?? "{}")).toMatchObject({
      title: "Changement : Forum MauriSup",
    });
  });

  test("a same-day cancellation is pushed during quiet hours", async () => {
    const event = await todayEvent();
    const person = await register(event.id, { name: "A B", firstName: "A", lastName: "B" });
    await subscribe(person.user.id);
    const night = new Date("2026-12-10T05:00:00Z");
    await database.db.transaction((tx) => notifyEventCancelledPush(tx, event.id, night));
    await database.db.transaction((tx) => notifyEventCancelledPush(tx, event.id, night));
    expect(await database.db.select().from(notifications)).toHaveLength(1);
    const { sent, transport } = recordingTransport();
    expect((await drainPushOutbox({ limit: 50, now: night, transport })).sent).toBe(1);
    expect(JSON.parse(sent[0]?.payload ?? "{}")).toMatchObject({
      title: "Forum MauriSup est annulé",
    });
  });
});

test("the opt-in registration digest counts yesterday in the event zone and is idempotent", async () => {
  const organizer = await createOrganizer(database.db);
  const event = await createEvent(
    database.db,
    {
      organizerId: organizer.id,
      status: "published",
      ctaMode: "register",
      startsAt: STARTS,
      endsAt: new Date("2026-12-10T21:00:00Z"),
      timezone: "Europe/Paris",
      registeredCount: 2,
    },
    { translations: [{ locale: "fr", title: "Forum MauriSup" }] },
  );
  for (const createdAt of ["2026-12-09T22:59:00Z", "2026-12-09T23:00:00Z"]) {
    const { registration } = await register(event.id, {
      name: "Fixture",
      firstName: "Test",
      lastName: "Fixture",
    });
    await database.db
      .update(registrations)
      .set({ createdAt: new Date(createdAt) })
      .where(eq(registrations.id, registration.id));
  }
  expect(await enqueueRegistrationDigests(database.db, MORNING)).toEqual({ created: 0, queued: 0 });
  await subscribe(organizer.ownerUserId);
  await database.db.insert(notificationPreferences).values({
    userId: organizer.ownerUserId,
    orgDailyRegistrations: true,
  });
  expect(await enqueueRegistrationDigests(database.db, MORNING)).toEqual({ created: 1, queued: 1 });
  expect(await enqueueRegistrationDigests(database.db, MORNING)).toEqual({ created: 0, queued: 0 });
  expect(await database.db.select().from(notifications)).toEqual([
    expect.objectContaining({
      category: "org_daily_registrations",
      userId: organizer.ownerUserId,
      title: "Hier : +1 inscription",
      body: "Forum MauriSup · 2 au total.",
    }),
  ]);
});

test("scanner morning notices go only to the event owner and that event's active agents", async () => {
  const { enqueueScannerMornings } = await import("@/features/notifications/scanner-morning");
  const organizer = await createOrganizer(database.db);
  const owner = organizer.ownerUserId;
  const day = {
    status: "published",
    ctaMode: "register",
    qrEnabled: true,
    organizerId: organizer.id,
    startsAt: STARTS,
    endsAt: new Date("2026-12-10T21:00:00Z"),
  } as const;
  const a = await createEvent(database.db, day, {
    translations: [{ locale: "fr", title: "Événement A" }],
  });
  const b = await createEvent(database.db, day, {
    translations: [{ locale: "fr", title: "Événement B" }],
  });
  const [agentA, agentB, revoked, invited] = await Promise.all(
    [0, 1, 2, 3].map(() => createUser(database.db)),
  );
  if (!agentA || !agentB || !revoked || !invited) throw new Error("Missing agents");
  await database.db.insert(eventStaff).values([
    { eventId: a.id, userId: agentA.id, email: agentA.email, invitedBy: owner },
    { eventId: b.id, userId: agentB.id, email: agentB.email, invitedBy: owner },
    {
      eventId: b.id,
      userId: revoked.id,
      email: revoked.email,
      invitedBy: owner,
      revokedAt: MORNING,
    },
    { eventId: b.id, email: invited.email, invitedBy: owner },
  ]);
  for (const id of [owner, agentA.id, agentB.id, revoked.id, invited.id]) await subscribe(id);
  expect(await enqueueScannerMornings(database.db, MORNING)).toEqual({ created: 4, queued: 4 });
  expect(await enqueueScannerMornings(database.db, MORNING)).toEqual({ created: 0, queued: 0 });
  const due = await database.db.select({ sendAfter: pushOutbox.sendAfter }).from(pushOutbox);
  expect(due).toEqual(Array.from({ length: 4 }, () => ({ sendAfter: MORNING })));
  const rows = await database.db
    .select({ userId: notifications.userId, url: notifications.url })
    .from(notifications)
    .where(eq(notifications.category, "event_day_scanner"));
  expect(rows).toHaveLength(4);
  expect(rows).toEqual(
    expect.arrayContaining([
      { userId: owner, url: `/fr/scan/${a.id}` },
      { userId: owner, url: `/fr/scan/${b.id}` },
      { userId: agentA.id, url: `/fr/scan/${a.id}` },
      { userId: agentB.id, url: `/fr/scan/${b.id}` },
    ]),
  );
});

test("an invitation notifies only a verified account with an active device and the category enabled", async () => {
  const { inviteScanAgent } = await import("@/features/scan/staff");
  const organizer = await createOrganizer(database.db);
  const actor = { userId: organizer.ownerUserId, role: "user" } as const;
  const event = await createEvent(
    database.db,
    { organizerId: organizer.id, qrEnabled: true },
    { translations: [{ locale: "fr", title: "Forum MauriSup" }] },
  );
  const enabled = await createUser(database.db, { emailVerified: true });
  const optedOut = await createUser(database.db, { emailVerified: true });
  const noDevice = await createUser(database.db, { emailVerified: true });
  await subscribe(enabled.id);
  await subscribe(optedOut.id);
  await database.db.insert(notificationPreferences).values({
    userId: optedOut.id,
    scanInvite: false,
  });
  for (const account of [enabled, optedOut, noDevice]) {
    expect(
      await inviteScanAgent(database.db, {
        eventId: event.id,
        email: account.email,
        actor,
        locale: "fr",
      }),
    ).toMatchObject({ ok: true });
  }
  expect(await database.db.select().from(notifications)).toEqual([
    expect.objectContaining({
      userId: enabled.id,
      category: "scan_invite",
      url: `/fr/scan/${event.id}`,
    }),
  ]);
  expect(await database.db.select().from(pushOutbox)).toEqual([
    expect.objectContaining({ userId: enabled.id, category: "scan_invite" }),
  ]);
});
