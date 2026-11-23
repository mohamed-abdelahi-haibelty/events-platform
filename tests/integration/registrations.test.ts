import { and, count, eq } from "drizzle-orm";
import { v7 } from "uuid";
import type * as OutboxModule from "@/lib/email/outbox";
import { afterAll, beforeEach, describe, expect, inject, test, vi } from "vitest";
import { createTestDatabase } from "../helpers/db";
import { createEvent, createOrganizer, createUser } from "../helpers/factories";
import { user } from "@/db/schema/auth";
import { emailOutbox } from "@/db/schema/email";
import { events } from "@/db/schema/events";
import { notifications, pushOutbox, pushSubscriptions } from "@/db/schema/notifications";
import { eventQuestions } from "@/db/schema/questions";
import { registrations } from "@/db/schema/registrations";
import { PRIVACY_POLICY_VERSION } from "@/lib/config";

const state = vi.hoisted(() => {
  process.env.APP_ENV = "test";
  process.env.BETTER_AUTH_SECRET = "integration-registrations-secret-32chars";
  return { failEnqueue: false };
});
vi.mock("server-only", () => ({}));
// The router's navigation module needs a Next runtime; only the event path is built here.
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
// Fails after the counter update and the insert of the same transaction.
vi.mock("@/lib/email/outbox", async (original) => {
  const actual = await original<typeof OutboxModule>();
  return {
    ...actual,
    enqueue: (async (...args: Parameters<typeof actual.enqueue>) => {
      if (state.failEnqueue) throw new Error("Outbox unavailable");
      return actual.enqueue(...args);
    }) as typeof actual.enqueue,
  };
});
const database = createTestDatabase(inject("databaseName"));
vi.mock("@/db", () => ({
  get db() {
    return database.db;
  },
}));
const { registerForEvent, cancelRegistration } = await import("@/features/registrations/service");
const { isUniqueViolation } = await import("@/db/errors");

const NOW = new Date("2026-11-10T12:00Z");
const NAMES = ["first_name", "last_name"] as const;
const LEVEL = "0190b000-0000-7000-8000-000000000101";
const L1 = "0190b000-0000-7000-8000-0000000001a1";
const L2 = "0190b000-0000-7000-8000-0000000001a2";

beforeEach(async () => {
  state.failEnqueue = false;
  await database.reset();
});
afterAll(() => database.close());

let people = 0;
function participant(overrides: Partial<typeof user.$inferInsert> = {}) {
  people += 1;
  return createUser(database.db, {
    firstName: `Prénom${people}`,
    lastName: `Nom${people}`,
    phone: "+22236000000",
    birthDate: "2003-04-05",
    locale: "ar",
    profileCompletedAt: new Date("2026-10-01T00:00Z"),
    ...overrides,
  });
}
const participants = (n: number) => Promise.all(Array.from({ length: n }, () => participant()));

function openEvent(overrides: Partial<typeof events.$inferInsert> = {}) {
  return createEvent(
    database.db,
    { status: "published", ctaMode: "register", capacity: 10, ...overrides },
    { translations: [{ locale: "fr", title: "Forum MauriSup" }] },
  );
}

type Consent = readonly string[];
const register = (
  userId: string,
  eventId: string,
  {
    answers = {},
    fields = NAMES,
    now = NOW,
  }: {
    answers?: Record<string, string | string[]>;
    fields?: Consent;
    now?: Date;
  } = {},
) =>
  registerForEvent(database.db, {
    userId,
    now,
    input: {
      eventId,
      answers,
      consent: { policyVersion: PRIVACY_POLICY_VERSION, fields: [...fields] as never },
    },
  });

async function countOf(eventId: string) {
  const [row] = await database.db
    .select({ registeredCount: events.registeredCount })
    .from(events)
    .where(eq(events.id, eventId));
  return row?.registeredCount;
}
async function confirmedOf(eventId: string) {
  const [row] = await database.db
    .select({ n: count() })
    .from(registrations)
    .where(and(eq(registrations.eventId, eventId), eq(registrations.status, "confirmed")));
  return row?.n;
}
const codesOf = (results: PromiseSettledResult<unknown>[]) =>
  results.flatMap((result) =>
    result.status === "rejected" ? [(result.reason as { code?: string }).code ?? "thrown"] : [],
  );

async function askQuestions(eventId: string) {
  await database.db.insert(eventQuestions).values([
    { eventId, position: 0, kind: "profile", profileField: "phone", isRequired: true },
    {
      id: LEVEL,
      eventId,
      position: 1,
      kind: "single_choice",
      label: { fr: "Niveau" },
      options: [
        { id: L1, label: { fr: "Licence 1" } },
        { id: L2, label: { fr: "Licence 2" } },
      ],
      isRequired: true,
    },
  ]);
}

describe("registering", () => {
  test("stores the consented snapshot, answers, consent and tokens, and queues the card", async () => {
    const event = await openEvent();
    await askQuestions(event.id);
    const person = await participant({ email: "aicha@example.test" });
    const result = await register(person.id, event.id, {
      answers: { [LEVEL]: L2 },
      fields: [...NAMES, "phone"],
    });

    expect(result.created).toBe(true);
    const [row] = await database.db.select().from(registrations);
    expect(row).toMatchObject({
      id: result.registrationId,
      eventId: event.id,
      userId: person.id,
      createdBy: person.id,
      status: "confirmed",
      source: "online",
      sharedProfile: {
        first_name: person.firstName,
        last_name: person.lastName,
        phone: "+22236000000",
      },
      answers: { [LEVEL]: L2 },
      consentPolicyVersion: PRIVACY_POLICY_VERSION,
      consentedAt: NOW,
      cancelledAt: null,
    });
    expect(row?.cardToken).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(row?.qrNonce).toMatch(/^[A-Za-z0-9_-]{16}$/);
    expect(await countOf(event.id)).toBe(1);
    expect(await database.db.select().from(emailOutbox)).toEqual([
      expect.objectContaining({
        toAddress: "aicha@example.test",
        template: "registration-card",
        locale: "ar",
        priority: 1,
        dedupeKey: `card:${result.registrationId}`,
        // The card itself, in the registrant's language; no QR without the option.
        payload: expect.objectContaining({
          eventTitle: "Forum MauriSup",
          // The names on the card are the frozen snapshot.
          firstName: row?.sharedProfile.first_name,
          lastName: row?.sharedProfile.last_name,
          reference: expect.stringMatching(/^[0-9A-F]{4}-[0-9A-F]{4}$/),
          cardUrl: `http://localhost:3000/ar/cards/${row?.cardToken}`,
          qrImageUrl: null,
          // An event without a cover image: the card block draws the ink placeholder.
          coverUrl: null,
          calendarUrl: `http://localhost:3000/api/events/${event.slug}/ics?locale=ar`,
        }),
      }),
    ]);
  });

  test("50 people at once for 10 places: exactly 10 confirmed, 40 told it is full", async () => {
    const event = await openEvent({ capacity: 10 });
    const crowd = await participants(50);
    const results = await Promise.allSettled(crowd.map((person) => register(person.id, event.id)));

    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(10);
    expect(codesOf(results)).toEqual(Array.from({ length: 40 }, () => "EVENT_FULL"));
    expect(await confirmedOf(event.id)).toBe(10);
    expect(await countOf(event.id)).toBe(10);
  });

  test("one person submitting 10 times at once: one registration, counted once, same id", async () => {
    const event = await openEvent();
    const person = await participant();
    const results = await Promise.all(
      Array.from({ length: 10 }, () => register(person.id, event.id)),
    );

    expect(new Set(results.map((result) => result.registrationId)).size).toBe(1);
    expect(results.filter((result) => result.created)).toHaveLength(1);
    expect(await confirmedOf(event.id)).toBe(1);
    expect(await countOf(event.id)).toBe(1);
    expect(await database.db.select().from(emailOutbox)).toHaveLength(1);
  });

  test("repeated submits for the last place all succeed with the same registration", async () => {
    const event = await openEvent({ capacity: 1 });
    const person = await participant();
    const results = await Promise.all(
      Array.from({ length: 5 }, () => register(person.id, event.id)),
    );

    expect(new Set(results.map((result) => result.registrationId)).size).toBe(1);
    expect(await countOf(event.id)).toBe(1);
  });

  test("without a capacity everyone is accepted and the counter stays exact", async () => {
    const event = await openEvent({ capacity: null });
    const crowd = await participants(25);
    await Promise.all(crowd.map((person) => register(person.id, event.id)));

    expect(await confirmedOf(event.id)).toBe(25);
    expect(await countOf(event.id)).toBe(25);
  });

  test.each([
    [
      "before opening",
      { registrationOpensAt: new Date("2026-11-11T00:00Z") },
      "REGISTRATION_NOT_OPEN",
    ],
    [
      "after closing",
      { registrationClosesAt: new Date("2026-11-09T00:00Z") },
      "REGISTRATION_CLOSED",
    ],
    ["on a cancelled event", { status: "cancelled" as const }, "EVENT_CANCELLED"],
    [
      "with an external link button",
      { ctaMode: "external_link" as const, ctaUrl: "https://example.test" },
      "NOT_FOUND",
    ],
    [
      "with a contact button",
      { ctaMode: "contact" as const, contactEmail: "contact@example.test" },
      "NOT_FOUND",
    ],
    ["without a button", { ctaMode: "none" as const }, "NOT_FOUND"],
    ["on an unpublished event", { status: "submitted" as const }, "NOT_FOUND"],
  ])("is refused %s, and nothing is written", async (_, overrides, code) => {
    const event = await openEvent(overrides);
    const person = await participant();
    await expect(register(person.id, event.id)).rejects.toMatchObject({ code });
    expect(await database.db.select().from(registrations)).toEqual([]);
    expect(await countOf(event.id)).toBe(0);
  });

  test("the opening and closing instants themselves are inside the window", async () => {
    const event = await openEvent({
      registrationOpensAt: new Date("2026-11-10T12:00Z"),
      registrationClosesAt: new Date("2026-11-12T00:00Z"),
    });
    const [first, second] = await participants(2);
    await register(first?.id ?? "", event.id, { now: new Date("2026-11-10T12:00Z") });
    await register(second?.id ?? "", event.id, { now: new Date("2026-11-12T00:00Z") });
    expect(await countOf(event.id)).toBe(2);
  });

  test("an event of an organizer who is no longer approved is refused", async () => {
    const organizer = await createOrganizer(database.db, { status: "suspended" });
    const event = await openEvent({ organizerId: organizer.id, sourceLabel: null });
    const person = await participant();
    await expect(register(person.id, event.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  test("an unknown event is not found", async () => {
    const person = await participant();
    await expect(register(person.id, "0190b000-0000-7000-8000-00000000dead")).rejects.toMatchObject(
      { code: "NOT_FOUND" },
    );
  });

  test("an incomplete profile, or a requested field the profile lacks, is refused", async () => {
    const event = await openEvent();
    await askQuestions(event.id);
    const newcomer = await participant({ profileCompletedAt: null });
    const noPhone = await participant({ phone: null });
    const fields = [...NAMES, "phone"];
    const answers = { [LEVEL]: L1 };
    await expect(register(newcomer.id, event.id, { answers, fields })).rejects.toMatchObject({
      code: "PROFILE_INCOMPLETE",
    });
    await expect(register(noPhone.id, event.id, { answers, fields })).rejects.toMatchObject({
      code: "PROFILE_INCOMPLETE",
    });
    expect(await countOf(event.id)).toBe(0);
  });

  test("answers are checked against the event's questions", async () => {
    const event = await openEvent();
    await askQuestions(event.id);
    const person = await participant();
    const fields = [...NAMES, "phone"];
    for (const answers of [{}, { [LEVEL]: "not-an-option" }, { [LEVEL]: L1, extra: "x" }])
      await expect(register(person.id, event.id, { answers, fields })).rejects.toMatchObject({
        code: "VALIDATION_FAILED",
      });
    expect(await countOf(event.id)).toBe(0);
  });

  test("a consent list that differs from the event's current one is a conflict", async () => {
    const event = await openEvent();
    await askQuestions(event.id);
    const person = await participant();
    const answers = { [LEVEL]: L1 };
    // The screen was opened before the organizer asked for the phone number.
    await expect(register(person.id, event.id, { answers })).rejects.toMatchObject({
      code: "CONFLICT",
    });
    await expect(
      register(person.id, event.id, { answers, fields: [...NAMES, "phone", "email"] }),
    ).rejects.toMatchObject({ code: "CONFLICT" });
    expect(await countOf(event.id)).toBe(0);
  });

  test("editing the profile afterwards leaves the shared snapshot unchanged", async () => {
    const event = await openEvent();
    await askQuestions(event.id);
    const person = await participant();
    await register(person.id, event.id, { answers: { [LEVEL]: L1 }, fields: [...NAMES, "phone"] });
    await database.db
      .update(user)
      .set({ firstName: "Changé", phone: "+22237000000" })
      .where(eq(user.id, person.id));

    const [row] = await database.db.select().from(registrations);
    expect(row?.sharedProfile).toEqual({
      first_name: person.firstName,
      last_name: person.lastName,
      phone: "+22236000000",
    });
  });

  test("a failure after the counter update rolls everything back", async () => {
    const event = await openEvent();
    const person = await participant();
    state.failEnqueue = true;
    await expect(register(person.id, event.id)).rejects.toThrow("Outbox unavailable");

    expect(await countOf(event.id)).toBe(0);
    expect(await database.db.select().from(registrations)).toEqual([]);
    expect(await database.db.select().from(emailOutbox)).toEqual([]);
  });

  test("the database itself refuses a second confirmed registration", async () => {
    const event = await openEvent();
    const person = await participant();
    await register(person.id, event.id);
    const [row] = await database.db.select().from(registrations);
    if (!row) throw new Error("Registration fixture missing");
    const error = await database.db
      .insert(registrations)
      .values({ ...row, id: v7(), cardToken: "another-token" })
      .then(
        () => null,
        (caught: unknown) => caught,
      );
    expect(isUniqueViolation(error, "registrations_event_user_confirmed_unique")).toBe(true);
    expect(isUniqueViolation(error, "registrations_card_token_unique")).toBe(false);
    expect(isUniqueViolation(new Error("other"), "registrations_card_token_unique")).toBe(false);
  });
});

const cancel = (userId: string, registrationId: string, now = NOW) =>
  cancelRegistration(database.db, { userId, registrationId, now });

describe("cancelling", () => {
  test("frees one place, which someone waiting can then take", async () => {
    const event = await openEvent({ capacity: 2 });
    const [first, second, waiting] = await participants(3);
    if (!first || !second || !waiting) throw new Error("Fixtures missing");
    const mine = await register(first.id, event.id);
    await register(second.id, event.id);
    await expect(register(waiting.id, event.id)).rejects.toMatchObject({ code: "EVENT_FULL" });

    expect(await cancel(first.id, mine.registrationId)).toEqual({
      eventId: event.id,
      eventSlug: event.slug,
      cancelled: true,
      registerAgain: true,
    });
    const [row] = await database.db
      .select()
      .from(registrations)
      .where(eq(registrations.id, mine.registrationId));
    expect(row).toMatchObject({ status: "cancelled", cancelledAt: NOW });
    expect(await countOf(event.id)).toBe(1);

    await register(waiting.id, event.id);
    expect(await countOf(event.id)).toBe(2);
    expect(await confirmedOf(event.id)).toBe(2);
  });

  test("capacity notices survive list retention and a refill", async () => {
    const organizer = await createOrganizer(database.db);
    const event = await openEvent({ organizerId: organizer.id, capacity: 1 });
    await database.db.insert(pushSubscriptions).values({
      userId: organizer.ownerUserId,
      endpoint: "https://push.example.test/capacity",
      p256dh: "p".repeat(87),
      auth: "a".repeat(22),
      userAgentLabel: "Chrome · Android",
      locale: "fr",
      timeZone: "Africa/Nouakchott",
    });
    const person = await participant();
    const original = await register(person.id, event.id);
    const notices = await database.db.select().from(notifications);
    expect(notices).toHaveLength(2);
    expect(notices).toEqual(
      expect.arrayContaining(
        [80, 100].map((threshold) =>
          expect.objectContaining({
            userId: organizer.ownerUserId,
            category: "org_capacity",
            dedupeKey: `org_capacity:${event.id}:${threshold}`,
          }),
        ),
      ),
    );
    expect(await database.db.select().from(pushOutbox)).toHaveLength(2);

    // Retention removes both the notices and their outbox rows, with the event untouched.
    await database.db.delete(notifications).where(eq(notifications.userId, organizer.ownerUserId));
    await cancel(person.id, original.registrationId);
    await register(person.id, event.id);
    expect(await countOf(event.id)).toBe(1);
    expect(await database.db.select().from(notifications)).toEqual([]);
    expect(await database.db.select().from(pushOutbox)).toEqual([]);
  });

  test("cancelling twice, even at once, releases the place once", async () => {
    const event = await openEvent();
    const [person, other] = await participants(2);
    if (!person || !other) throw new Error("Fixtures missing");
    await register(other.id, event.id);
    const mine = await register(person.id, event.id);
    const results = await Promise.all(
      Array.from({ length: 5 }, () => cancel(person.id, mine.registrationId)),
    );
    expect(results.filter((result) => result.cancelled)).toHaveLength(1);
    expect(await cancel(person.id, mine.registrationId)).toEqual({
      eventId: event.id,
      eventSlug: event.slug,
      cancelled: false,
      registerAgain: true,
    });
    expect(await countOf(event.id)).toBe(1);
  });

  test("someone else's registration is not found", async () => {
    const event = await openEvent();
    const [person, stranger] = await participants(2);
    if (!person || !stranger) throw new Error("Fixtures missing");
    const mine = await register(person.id, event.id);
    await expect(cancel(stranger.id, mine.registrationId)).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    expect(await countOf(event.id)).toBe(1);
  });

  test("queues one cancellation email in the registrant's language", async () => {
    const event = await openEvent();
    const person = await participant();
    const mine = await register(person.id, event.id);
    await cancel(person.id, mine.registrationId);
    await cancel(person.id, mine.registrationId);
    const queued = await database.db
      .select()
      .from(emailOutbox)
      .where(eq(emailOutbox.template, "registration-cancelled"));
    expect(queued).toHaveLength(1);
    expect(queued[0]).toMatchObject({
      toAddress: person.email,
      locale: "ar",
      dedupeKey: `cancelled:${mine.registrationId}`,
      payload: {
        eventTitle: "Forum MauriSup",
        cancelledAt: NOW.toISOString(),
        eventUrl: expect.stringContaining(`/ar/events/${event.slug}`),
      },
    });
  });

  test("by card token, only the owner's registration", async () => {
    const event = await openEvent();
    const [person, stranger] = await participants(2);
    if (!person || !stranger) throw new Error("Fixtures missing");
    const mine = await register(person.id, event.id);
    const [row] = await database.db
      .select({ cardToken: registrations.cardToken })
      .from(registrations)
      .where(eq(registrations.id, mine.registrationId));
    if (!row) throw new Error("Registration not found");
    await expect(
      cancelRegistration(database.db, { userId: stranger.id, cardToken: row.cardToken, now: NOW }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(await countOf(event.id)).toBe(1);
    expect(
      await cancelRegistration(database.db, {
        userId: person.id,
        cardToken: row.cardToken,
        now: NOW,
      }),
    ).toMatchObject({ cancelled: true });
    expect(await countOf(event.id)).toBe(0);
  });

  test("does not offer registering again when the event is closed to registration", async () => {
    const event = await openEvent({ registrationClosesAt: new Date("2026-11-12T00:00Z") });
    const person = await participant();
    const mine = await register(person.id, event.id);
    expect(
      await cancel(person.id, mine.registrationId, new Date("2026-11-15T00:00Z")),
    ).toMatchObject({ cancelled: true, registerAgain: false });
  });

  test("is refused once the event has ended", async () => {
    const event = await openEvent();
    const person = await participant();
    const mine = await register(person.id, event.id);
    await expect(
      cancel(person.id, mine.registrationId, new Date("2026-11-20T18:00:01Z")),
    ).rejects.toMatchObject({ code: "INVALID_TRANSITION" });
    expect(await countOf(event.id)).toBe(1);
  });

  test("only one concurrent registration earns the first-registration offer", async () => {
    const person = await participant();
    const left = await openEvent();
    const right = await openEvent();
    const results = await Promise.all([
      register(person.id, left.id),
      register(person.id, right.id),
    ]);
    expect(results.map((result) => result.firstRegistration).sort()).toEqual([false, true]);
  });

  test("registering again after cancelling creates a new registration with new tokens", async () => {
    const event = await openEvent();
    const person = await participant();
    const first = await register(person.id, event.id);
    await cancel(person.id, first.registrationId);
    const second = await register(person.id, event.id);

    expect(first.firstRegistration).toBe(true);
    expect(second).toEqual({
      firstRegistration: false,
      registrationId: expect.any(String),
      created: true,
      cardToken: expect.stringMatching(/^[A-Za-z0-9_-]{22}$/),
    });
    expect(second.registrationId).not.toBe(first.registrationId);
    const rows = await database.db
      .select()
      .from(registrations)
      .where(eq(registrations.userId, person.id));
    expect(rows).toHaveLength(2);
    expect(new Set(rows.map((row) => row.cardToken)).size).toBe(2);
    expect(new Set(rows.map((row) => row.qrNonce)).size).toBe(2);
    expect(await countOf(event.id)).toBe(1);
    // Two card emails, plus the cancellation email in between.
    const templates = (await database.db.select().from(emailOutbox)).map((row) => row.template);
    expect(templates.sort()).toEqual([
      "registration-cancelled",
      "registration-card",
      "registration-card",
    ]);
  });

  test("a random burst of cancels and registrations at full capacity keeps the count exact", async () => {
    const capacity = 8;
    const event = await openEvent({ capacity });
    const holders = await participants(capacity);
    const held = await Promise.all(holders.map((person) => register(person.id, event.id)));
    const newcomers = await participants(16);
    // Deterministic shuffle (linear congruential generator, fixed seed).
    let seed = 25;
    const random = () => (seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31;
    const operations = [
      ...held.map(
        (registration, index) => () =>
          cancel(holders[index]?.id ?? "", registration.registrationId),
      ),
      ...newcomers.map((person) => () => register(person.id, event.id)),
      // Some holders also register again (idempotent while still confirmed).
      ...holders.slice(0, 4).map((person) => () => register(person.id, event.id)),
    ].sort(() => random() - 0.5);

    const results = await Promise.allSettled(operations.map((operation) => operation()));
    expect(codesOf(results).every((code) => code === "EVENT_FULL")).toBe(true);
    const confirmed = await confirmedOf(event.id);
    expect(await countOf(event.id)).toBe(confirmed);
    expect(confirmed).toBeLessThanOrEqual(capacity);
  });
});
