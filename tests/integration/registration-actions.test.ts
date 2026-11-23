import { eq } from "drizzle-orm";
import type * as SessionModule from "@/lib/authz/session";
import { afterAll, afterEach, beforeEach, describe, expect, inject, test, vi } from "vitest";
import { useFixedClock } from "../helpers/clock";
import { createTestDatabase } from "../helpers/db";
import { createEvent, createUser } from "../helpers/factories";
import { emailDailyUsage } from "@/db/schema/email";
import { events } from "@/db/schema/events";
import { registrations } from "@/db/schema/registrations";
import { eventCountTag } from "@/lib/cache/tags";
import { PRIVACY_POLICY_VERSION, REGISTRATION } from "@/lib/config";

const state = vi.hoisted(() => {
  process.env.APP_ENV = "test";
  process.env.BETTER_AUTH_SECRET = "integration-registration-actions-secret-32";
  return { userId: "" };
});
const spies = vi.hoisted(() => ({ updateTag: vi.fn(), trackServer: vi.fn(), kickOutbox: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ cookie: "hec.session_token=fixture" }),
}));
vi.mock("next/cache", () => ({
  updateTag: spies.updateTag,
  cacheTag: vi.fn(),
  cacheLife: vi.fn(),
}));
vi.mock("@/lib/auth/server", () => ({ auth: {} }));
vi.mock("@/lib/analytics/server", () => ({ trackServer: spies.trackServer }));
vi.mock("@/lib/email/kick", () => ({ kickOutbox: spies.kickOutbox }));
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
const { registerAction, cancelRegistrationAction } =
  await import("@/features/registrations/actions");

const NOW = new Date("2026-11-10T12:00Z");
let restoreClock: () => void;
let eventId: string;

const participant = () =>
  createUser(database.db, {
    firstName: "Aïcha",
    lastName: "Mint Ahmed",
    profileCompletedAt: new Date("2026-10-01T00:00Z"),
  });
const input = (overrides: Record<string, unknown> = {}) => ({
  eventId,
  answers: {},
  consent: { policyVersion: PRIVACY_POLICY_VERSION, fields: ["first_name", "last_name"] },
  ...overrides,
});
const tracked = (event: string) =>
  spies.trackServer.mock.calls.filter(([, name]) => name === event).map(([, , props]) => props);
const countRefreshes = () =>
  spies.updateTag.mock.calls.filter(([tag]) => tag === eventCountTag(eventId)).length;

beforeEach(async () => {
  await database.reset();
  vi.clearAllMocks();
  restoreClock = useFixedClock(NOW);
  const event = await createEvent(database.db, {
    status: "published",
    ctaMode: "register",
    capacity: 2,
  });
  eventId = event.id;
  state.userId = (await participant()).id;
});
afterEach(() => restoreClock());
afterAll(() => database.close());

describe("registerAction", () => {
  test("registers, sends the email after the response, refreshes the count and tracks it", async () => {
    const result = await registerAction(input(), "fr");
    expect(result).toEqual({
      ok: true,
      data: {
        registrationId: expect.any(String),
        created: true,
        firstRegistration: true,
        cardToken: expect.stringMatching(/^[A-Za-z0-9_-]{22}$/),
        emailDelayed: false,
      },
    });
    expect(spies.kickOutbox).toHaveBeenCalled();
    expect(countRefreshes()).toBe(1);
    expect(tracked("registration_completed")).toEqual([{}]);

    // Submitting again returns the same registration and changes nothing.
    const again = await registerAction(input(), "fr");
    expect(again).toEqual({
      ok: true,
      data: {
        registrationId: result.ok && result.data.registrationId,
        created: false,
        firstRegistration: false,
        cardToken: result.ok && result.data.cardToken,
        emailDelayed: false,
      },
    });
    expect(tracked("registration_completed")).toHaveLength(1);
  });

  test("says when today's email budget is spent, so the card email waits", async () => {
    await database.db
      .insert(emailDailyUsage)
      .values({ day: NOW.toISOString().slice(0, 10), sentCount: 1_000_000 });
    const result = await registerAction(input(), "fr");
    expect(result).toMatchObject({ ok: true, data: { created: true, emailDelayed: true } });
  });

  test("the public count is refreshed at most once a minute per event", async () => {
    await registerAction(input(), "fr");
    state.userId = (await participant()).id;
    await registerAction(input(), "fr");
    expect(countRefreshes()).toBe(1);

    vi.setSystemTime(new Date(NOW.getTime() + REGISTRATION.countRefreshSeconds * 1000));
    const [first] = await database.db.select().from(registrations).limit(1);
    state.userId = first?.userId ?? "";
    await cancelRegistrationAction({ registrationId: first?.id }, "fr");
    expect(countRefreshes()).toBe(2);
  });

  test("a refusal answers its code and is tracked with it", async () => {
    await database.db
      .update(events)
      .set({ capacity: 1, registeredCount: 1 })
      .where(eq(events.id, eventId));
    const result = await registerAction(input(), "fr");
    expect(result).toMatchObject({ ok: false, error: { code: "EVENT_FULL" } });
    expect(tracked("registration_failed")).toEqual([{ code: "EVENT_FULL" }]);
    expect(countRefreshes()).toBe(0);
  });

  test("a policy version other than the current one is invalid input", async () => {
    const result = await registerAction(
      input({ consent: { policyVersion: "0.0", fields: ["first_name", "last_name"] } }),
      "fr",
    );
    expect(result).toMatchObject({
      ok: false,
      error: { code: "VALIDATION_FAILED", fields: { "consent.policyVersion": expect.any(String) } },
    });
    expect(await database.db.select().from(registrations)).toEqual([]);
  });

  test("is limited per person", async () => {
    for (let attempt = 0; attempt < REGISTRATION.attemptsPerHour; attempt += 1)
      expect((await registerAction(input(), "fr")).ok).toBe(true);
    expect(await registerAction(input(), "fr")).toMatchObject({
      ok: false,
      error: { code: "RATE_LIMITED" },
    });
    expect(tracked("registration_failed")).toEqual([{ code: "RATE_LIMITED" }]);
    // Someone else is not affected.
    state.userId = (await participant()).id;
    expect((await registerAction(input(), "fr")).ok).toBe(true);
  });

  test("needs a signed-in person", async () => {
    state.userId = "";
    expect(await registerAction(input(), "fr")).toMatchObject({
      ok: false,
      error: { code: "UNAUTHENTICATED" },
    });
  });
});

describe("cancelRegistrationAction", () => {
  test("cancels once, releases the place and tracks it", async () => {
    const registered = await registerAction(input(), "fr");
    if (!registered.ok) throw new Error(registered.error.code);
    const registrationId = registered.data.registrationId;

    // The event still takes registrations: the success state offers "Register again".
    expect(await cancelRegistrationAction({ registrationId }, "fr")).toEqual({
      ok: true,
      data: { cancelled: true, registerAgain: true },
    });
    expect(await cancelRegistrationAction({ registrationId }, "fr")).toEqual({
      ok: true,
      data: { cancelled: false, registerAgain: true },
    });
    expect(tracked("registration_cancelled")).toEqual([{}]);
    const [event] = await database.db.select().from(events).where(eq(events.id, eventId));
    expect(event?.registeredCount).toBe(0);
  });

  test("expires the public count at once, even right after registering", async () => {
    const registered = await registerAction(input(), "fr");
    if (!registered.ok) throw new Error(registered.error.code);
    const before = countRefreshes();
    await cancelRegistrationAction({ registrationId: registered.data.registrationId }, "fr");
    expect(countRefreshes()).toBe(before + 1);
    expect(spies.kickOutbox).toHaveBeenCalled();
  });

  test("cancels the caller's own registration by its card token", async () => {
    const registered = await registerAction(input(), "fr");
    if (!registered.ok) throw new Error(registered.error.code);
    const [row] = await database.db
      .select({ cardToken: registrations.cardToken })
      .from(registrations)
      .where(eq(registrations.id, registered.data.registrationId));
    if (!row) throw new Error("Registration not found");
    expect(await cancelRegistrationAction({ cardToken: row.cardToken }, "fr")).toMatchObject({
      ok: true,
      data: { cancelled: true },
    });
  });

  test("another person's card token is not found, and nothing changes", async () => {
    const registered = await registerAction(input(), "fr");
    if (!registered.ok) throw new Error(registered.error.code);
    const [row] = await database.db
      .select({ cardToken: registrations.cardToken })
      .from(registrations)
      .where(eq(registrations.id, registered.data.registrationId));
    if (!row) throw new Error("Registration not found");
    state.userId = (await participant()).id;
    expect(await cancelRegistrationAction({ cardToken: row.cardToken }, "fr")).toMatchObject({
      ok: false,
      error: { code: "NOT_FOUND" },
    });
    const [after] = await database.db
      .select({ status: registrations.status })
      .from(registrations)
      .where(eq(registrations.id, registered.data.registrationId));
    expect(after?.status).toBe("confirmed");
  });

  test("another person's registration is not found", async () => {
    const registered = await registerAction(input(), "fr");
    if (!registered.ok) throw new Error(registered.error.code);
    state.userId = (await participant()).id;
    expect(
      await cancelRegistrationAction({ registrationId: registered.data.registrationId }, "fr"),
    ).toMatchObject({ ok: false, error: { code: "NOT_FOUND" } });
  });
});
