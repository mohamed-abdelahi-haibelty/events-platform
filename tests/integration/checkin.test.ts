import { and, eq, sql } from "drizzle-orm";
import { v7 } from "uuid";
import type * as AuditModule from "@/lib/audit";
import type * as SessionModule from "@/lib/authz/session";
import { afterAll, afterEach, beforeEach, describe, expect, inject, test, vi } from "vitest";

import { auditLog } from "@/db/schema/audit";
import { checkIns } from "@/db/schema/checkins";
import { eventDays, events } from "@/db/schema/events";
import { eventQuestions } from "@/db/schema/questions";
import { registrations } from "@/db/schema/registrations";
import { PRIVACY_POLICY_VERSION } from "@/lib/config";

import { createTestDatabase } from "../helpers/db";
import { createEvent, createOrganizer, createUser } from "../helpers/factories";

const state = vi.hoisted(() => {
  process.env.APP_ENV = "test";
  process.env.BETTER_AUTH_SECRET = "integration-checkin-secret-32-chars!!";
  return { userId: "", failAudit: false };
});
vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({
  connection: async () => undefined,
  after: (task: () => unknown) => task(),
}));
// Check-in writes expire the report: by `updateTag` in actions, `revalidateTag` in the sync route.
vi.mock("next/cache", () => ({
  updateTag: () => undefined,
  revalidateTag: () => undefined,
  // The event dashboard reads the report's cached aggregates.
  cacheTag: () => undefined,
  cacheLife: () => undefined,
}));
vi.mock("next-intl/server", () => ({
  getTranslations: async () => (key: string) => `[${key}]`,
}));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ cookie: "hec.session_token=fixture" }),
}));
vi.mock("@/lib/auth/server", () => ({ auth: {} }));
vi.mock("@/lib/analytics/server", () => ({ trackServer: () => undefined }));
vi.mock("@/lib/i18n/navigation", () => ({ getPathname: () => "/" }));
vi.mock("@/lib/authz/session", async (original) => ({
  ...(await original<typeof SessionModule>()),
  readSession: async () =>
    state.userId
      ? { ok: true, value: { userId: state.userId, role: "user" } }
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

const { checkIn, removeCheckIn } = await import("@/features/checkin/service");
const { registerWalkIn } = await import("@/features/checkin/walk-in");
const { getCheckInScreen } = await import("@/features/checkin/queries");
const { checkInAction, walkInAction } = await import("@/features/checkin/actions");
const { cancelRegistration } = await import("@/features/registrations/service");
const { listRegistrants } = await import("@/features/registrations/registrants");
const { listMyRegistrations } = await import("@/features/registrations/my-events");

const db = database.db;
const TZ = "Africa/Nouakchott";
// A three-day event, 09:00 → 17:00 each day; "now" is the second day.
const NOW = new Date("2026-11-21T10:00:00Z");
let ownerId: string;
let actor: { userId: string; role: "user" };
let eventId: string;
let dayIds: string[];
let tokenSeq = 0;

beforeEach(async () => {
  await database.reset();
  state.failAudit = false;
  const organizer = await createOrganizer(db);
  ownerId = organizer.ownerUserId;
  state.userId = ownerId;
  actor = { userId: ownerId, role: "user" };
  const event = await createEvent(
    db,
    {
      organizerId: organizer.id,
      status: "published",
      timezone: TZ,
      capacity: 100,
      startsAt: new Date("2026-11-20T09:00:00Z"),
      endsAt: new Date("2026-11-22T17:00:00Z"),
    },
    {
      days: ["20", "21", "22"].map((date) => ({
        dayDate: `2026-11-${date}`,
        startsAt: new Date(`2026-11-${date}T09:00:00Z`),
        endsAt: new Date(`2026-11-${date}T17:00:00Z`),
      })),
    },
  );
  eventId = event.id;
  dayIds = (
    await db
      .select({ id: eventDays.id })
      .from(eventDays)
      .where(eq(eventDays.eventId, eventId))
      .orderBy(eventDays.dayDate)
  ).map((row) => row.id);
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
      sharedProfile: { first_name: "Aïcha", last_name: "Mint Ahmed", phone: "+22236001122" },
      consentPolicyVersion: PRIVACY_POLICY_VERSION,
      consentedAt: new Date("2026-11-10T10:00Z"),
      cardToken: `card-token-${tokenSeq}-${userId.slice(-8)}`.padEnd(22, "x").slice(0, 22),
      qrNonce: `nonce-${tokenSeq}`,
      ...overrides,
    })
    .returning();
  if (!row) throw new Error("registration not inserted");
  await db
    .update(events)
    .set({ registeredCount: sql`${events.registeredCount} + 1` })
    .where(eq(events.id, eventId));
  return row;
}

function attempt(
  registrationId: string,
  day = 1,
  extra: Partial<Parameters<typeof checkIn>[1]> = {},
) {
  return {
    eventId,
    registrationId,
    eventDayId: dayIds[day] ?? "",
    override: false,
    method: "manual" as const,
    actor,
    at: NOW,
    clientUuid: v7(),
    now: NOW,
    ...extra,
  };
}

const liveCheckIns = (registrationId: string) =>
  db
    .select()
    .from(checkIns)
    .where(and(eq(checkIns.registrationId, registrationId), sql`${checkIns.removedAt} is null`));
const audits = (action: string) => db.select().from(auditLog).where(eq(auditLog.action, action));

function walkIn(extra: Record<string, unknown> = {}) {
  return {
    eventId,
    eventDayId: dayIds[1] ?? "",
    override: false,
    clientUuid: v7(),
    firstName: "Sidi",
    lastName: "Ould Cheikh",
    phone: "+22236998877",
    answers: {},
    ...extra,
  };
}

describe("checkIn", () => {
  test("two concurrent check-ins for the same registration and day: one row, one QR_ALREADY_USED", async () => {
    const registration = await register();
    const results = await Promise.all([
      checkIn(db, attempt(registration.id)),
      checkIn(db, attempt(registration.id)),
    ]);
    expect(results.filter((result) => result.ok)).toHaveLength(1);
    const refused = results.find((result) => !result.ok);
    const winner = results.find((result) => result.ok);
    expect(refused).toMatchObject({ ok: false, code: "QR_ALREADY_USED" });
    if (refused?.ok === false && refused.code === "QR_ALREADY_USED" && winner?.ok)
      expect(refused.original).toEqual({
        id: winner.checkIn.id,
        at: winner.checkIn.at,
        method: "manual",
      });
    expect(await liveCheckIns(registration.id)).toHaveLength(1);
  });

  test("once per day on each of three days; per-day and total counts are right", async () => {
    const a = await register();
    const b = await register();
    for (const day of [0, 1, 2])
      expect((await checkIn(db, attempt(a.id, day, { override: day !== 1 }))).ok).toBe(true);
    expect((await checkIn(db, attempt(b.id, 1))).ok).toBe(true);
    expect((await checkIn(db, attempt(a.id, 2, { override: true }))).ok).toBe(false);

    vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
    try {
      const screen = await getCheckInScreen({ eventId, dayId: null, q: null, locale: "fr" });
      expect(screen?.selectedDay.id).toBe(dayIds[1]);
      expect(screen?.counts).toEqual({ present: 2, registered: 2, total: 4, walkIns: 0 });
      const first = await getCheckInScreen({
        eventId,
        dayId: dayIds[0] ?? null,
        q: null,
        locale: "fr",
      });
      expect(first?.counts.present).toBe(1);
      expect(first?.override).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  test("a replay with the same client_uuid returns the original result", async () => {
    const registration = await register();
    const input = attempt(registration.id);
    const first = await checkIn(db, input);
    const again = await checkIn(db, { ...input, at: new Date("2026-11-21T10:05:00Z") });
    expect(first.ok && again.ok).toBe(true);
    if (first.ok && again.ok) {
      expect(again.replayed).toBe(true);
      expect(again.checkIn).toEqual(first.checkIn);
    }
    expect(await liveCheckIns(registration.id)).toHaveLength(1);
    expect(await audits("check_in.manual")).toHaveLength(1);
  });

  test("a manual check-in writes its audit row atomically", async () => {
    const registration = await register();
    const result = await checkIn(db, attempt(registration.id));
    const [row] = await audits("check_in.manual");
    expect(result.ok && row?.entityId === result.checkIn.id).toBe(true);
    expect(row?.metadata).toEqual({ relatedId: registration.id });

    const other = await register();
    state.failAudit = true;
    await expect(checkIn(db, attempt(other.id))).rejects.toThrow("audit store unavailable");
    expect(await liveCheckIns(other.id)).toHaveLength(0);
  });

  test("a cancelled registration, another event's registration and a wrong day are refused", async () => {
    const cancelled = await register({ status: "cancelled", cancelledAt: NOW });
    expect(await checkIn(db, attempt(cancelled.id))).toEqual({
      ok: false,
      code: "REGISTRATION_CANCELLED",
    });

    const otherEvent = await createEvent(db, { status: "published", timezone: TZ });
    const stranger = await register({ eventId: otherEvent.id });
    expect(await checkIn(db, attempt(stranger.id))).toEqual({ ok: false, code: "QR_WRONG_EVENT" });

    const confirmed = await register();
    expect(await checkIn(db, attempt(confirmed.id, 0))).toEqual({
      ok: false,
      code: "NOT_EVENT_DAY",
    });
    expect(await liveCheckIns(cancelled.id)).toHaveLength(0);
  });

  test("a checked-in registration can no longer be cancelled by the participant", async () => {
    const registration = await register();
    await checkIn(db, attempt(registration.id));
    await expect(
      cancelRegistration(db, {
        userId: registration.userId ?? "",
        registrationId: registration.id,
        now: NOW,
      }),
    ).rejects.toMatchObject({ code: "INVALID_TRANSITION" });
  });
});

describe("attendance where it is read", () => {
  test("the registrant list and My events show each day present, removed check-ins excluded", async () => {
    const registration = await register();
    await checkIn(db, attempt(registration.id, 0, { override: true }));
    const second = await checkIn(db, attempt(registration.id, 1));
    await checkIn(db, attempt(registration.id, 2, { override: true }));
    if (!second.ok) throw new Error("check-in refused");
    await removeCheckIn(db, { eventId, checkInId: second.checkIn.id, actor, reason: "Erreur" });

    const page = await listRegistrants(db, {
      eventId,
      filters: {},
      timeZone: TZ,
      locale: "fr",
      cursor: null,
    });
    expect(page.rows[0]?.checkIns.map((row) => [row.dayDate, row.method])).toEqual([
      ["2026-11-20", "manual"],
      ["2026-11-22", "manual"],
    ]);
    const mine = await listMyRegistrations(db, {
      userId: registration.userId ?? "",
      scope: "past",
      cursor: null,
      locale: "fr",
      now: new Date("2026-12-01T00:00:00Z"),
    });
    expect(mine.items[0]).toMatchObject({ daysPresent: 2, dayCount: 3 });
  });
});

describe("removeCheckIn", () => {
  test("undo within the window needs no reason; afterwards a reason is required; both audited", async () => {
    const registration = await register();
    const result = await checkIn(db, attempt(registration.id));
    if (!result.ok) throw new Error("check-in refused");
    const [row] = await db.select().from(checkIns).where(eq(checkIns.id, result.checkIn.id));
    const created = row?.createdAt ?? NOW;

    await expect(
      removeCheckIn(db, {
        eventId,
        checkInId: result.checkIn.id,
        actor,
        reason: null,
        now: new Date(created.getTime() + 60_000),
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    expect(
      await removeCheckIn(db, {
        eventId,
        checkInId: result.checkIn.id,
        actor,
        reason: null,
        now: new Date(created.getTime() + 3_000),
      }),
    ).toEqual({ removed: true, registrationId: registration.id });
    expect(await liveCheckIns(registration.id)).toHaveLength(0);
    expect(await audits("check_in.undone")).toHaveLength(1);

    // Present again after the undo, then corrected later with a reason.
    const again = await checkIn(db, attempt(registration.id));
    if (!again.ok) throw new Error("second check-in refused");
    await removeCheckIn(db, {
      eventId,
      checkInId: again.checkIn.id,
      actor,
      reason: "Mauvaise personne",
    });
    const [correction] = await audits("check_in.removed");
    expect(correction?.metadata).toEqual({
      relatedId: registration.id,
      reason: "Mauvaise personne",
    });
    // Both rows are kept as history.
    expect(
      await db.select().from(checkIns).where(eq(checkIns.registrationId, registration.id)),
    ).toHaveLength(2);
  });
});

describe("walk-ins", () => {
  test("registers, consents on site and checks in, with both audit rows, in one go", async () => {
    const result = await registerWalkIn(db, { input: walkIn(), actor, now: NOW });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const [registration] = await db
      .select()
      .from(registrations)
      .where(eq(registrations.id, result.registrationId));
    expect(registration).toMatchObject({
      source: "walk_in",
      userId: null,
      status: "confirmed",
      createdBy: ownerId,
      consentPolicyVersion: PRIVACY_POLICY_VERSION,
      consentedAt: NOW,
      sharedProfile: { first_name: "Sidi", last_name: "Ould Cheikh", phone: "+22236998877" },
    });
    expect(await liveCheckIns(result.registrationId)).toMatchObject([{ method: "walk_in" }]);
    expect(await audits("registration.walk_in")).toHaveLength(1);
    expect(await audits("check_in.walk_in")).toHaveLength(1);
    const [event] = await db.select().from(events).where(eq(events.id, eventId));
    expect(event?.registeredCount).toBe(1);
  });

  test("a failing audit leaves nothing behind", async () => {
    state.failAudit = true;
    await expect(registerWalkIn(db, { input: walkIn(), actor, now: NOW })).rejects.toThrow();
    expect(await db.select().from(registrations)).toHaveLength(0);
    const [event] = await db.select().from(events).where(eq(events.id, eventId));
    expect(event?.registeredCount).toBe(0);
  });

  test("at full capacity it is refused and creates nothing", async () => {
    await db.update(events).set({ capacity: 1 }).where(eq(events.id, eventId));
    await register();
    await expect(registerWalkIn(db, { input: walkIn(), actor, now: NOW })).rejects.toMatchObject({
      code: "EVENT_FULL",
    });
    expect(await db.select().from(registrations)).toHaveLength(1);
    expect(await db.select().from(checkIns)).toHaveLength(0);
  });

  test("required questions must be answered; a replay returns the first registration", async () => {
    const [question] = await db
      .insert(eventQuestions)
      .values({
        eventId,
        kind: "short_text",
        position: 0,
        label: { fr: "Établissement" },
        isRequired: true,
      })
      .returning();
    await expect(registerWalkIn(db, { input: walkIn(), actor, now: NOW })).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });
    const input = walkIn({ answers: { [question?.id ?? ""]: "Lycée" } });
    const first = await registerWalkIn(db, { input, actor, now: NOW });
    const again = await registerWalkIn(db, { input, actor, now: NOW });
    expect(first.ok && again.ok && again.registrationId === first.registrationId).toBe(true);
    expect(await db.select().from(registrations)).toHaveLength(1);
  });
});

describe("authorization", () => {
  test("another organizer can neither check in, register a walk-in, nor search", async () => {
    const registration = await register();
    const other = await createOrganizer(db);
    state.userId = other.ownerUserId;
    const input = {
      eventId,
      registrationId: registration.id,
      eventDayId: dayIds[1],
      override: true,
      clientUuid: v7(),
    };
    expect(await checkInAction(input, "fr")).toMatchObject({
      ok: false,
      error: { code: "FORBIDDEN" },
    });
    expect(await walkInAction(walkIn({ override: true }), "fr")).toMatchObject({
      ok: false,
      error: { code: "FORBIDDEN" },
    });
    expect(await getCheckInScreen({ eventId, dayId: null, q: "aïcha", locale: "fr" })).toBeNull();
    expect(await db.select().from(checkIns)).toHaveLength(0);
  });

  test("the owner's search finds by name or phone, with the day's check-in", async () => {
    const registration = await register();
    await checkIn(db, attempt(registration.id, 0, { override: true }));
    const byPhone = await getCheckInScreen({
      eventId,
      dayId: dayIds[0] ?? null,
      q: "36 00 11",
      locale: "fr",
    });
    expect(byPhone?.candidates).toMatchObject([
      { id: registration.id, phone: "+22236001122", checkIn: { method: "manual" } },
    ]);
    const byName = await getCheckInScreen({
      eventId,
      dayId: dayIds[2] ?? null,
      q: "mint",
      locale: "fr",
    });
    expect(byName?.candidates).toMatchObject([{ id: registration.id, checkIn: null }]);
  });

  test("the search says when it shows only the first results", async () => {
    const { CHECKIN } = await import("@/lib/config");
    for (let index = 0; index <= CHECKIN.searchLimit; index += 1)
      await register({
        sharedProfile: { first_name: "Mohamed", last_name: `Salem ${index}` },
      });
    const screen = await getCheckInScreen({ eventId, dayId: null, q: "mohamed", locale: "fr" });
    expect(screen?.candidates).toHaveLength(CHECKIN.searchLimit);
    expect(screen?.more).toBe(true);
    expect(screen?.candidates?.[0]?.registeredAt).toBeInstanceOf(Date);
    const one = await getCheckInScreen({ eventId, dayId: null, q: "salem 3", locale: "fr" });
    expect(one?.more).toBe(false);
  });
});

describe("scan staff", () => {
  test("invites by email, grants only the appointed event's check-in, and revokes immediately", async () => {
    const { requireEventAccess } = await import("@/lib/authz");
    const { inviteScanAgent, revokeScanAgent } = await import("@/features/scan/staff");
    const { emailOutbox } = await import("@/db/schema/email");
    const email = "new-scan-agent@example.test";

    await expect(inviteScanAgent(db, { eventId, email, actor, locale: "fr" })).resolves.toEqual({
      ok: false,
      code: "OPTION_NOT_ACTIVE",
    });

    await db.update(events).set({ qrEnabled: true }).where(eq(events.id, eventId));
    const invited = await inviteScanAgent(db, { eventId, email, actor, locale: "fr" });
    if (!invited.ok) throw new Error(invited.code);
    await expect(inviteScanAgent(db, { eventId, email, actor, locale: "fr" })).resolves.toEqual({
      ok: false,
      code: "CONFLICT",
    });
    expect(await db.select().from(emailOutbox)).toMatchObject([
      { template: "scan-agent-invited", toAddress: email, payload: { eventId } },
    ]);

    const agent = await createUser(db, { email });
    state.userId = agent.id;
    await expect(requireEventAccess(eventId, "check_in")).resolves.toEqual({
      ok: false,
      code: "FORBIDDEN",
    });
    const { user } = await import("@/db/schema/auth");
    await db.update(user).set({ emailVerified: true }).where(eq(user.id, agent.id));
    await expect(requireEventAccess(eventId, "check_in")).resolves.toMatchObject({
      ok: true,
      value: { scanAgent: true },
    });
    await expect(requireEventAccess(eventId, "manage")).resolves.toEqual({
      ok: false,
      code: "FORBIDDEN",
    });
    const other = await createEvent(db, { qrEnabled: true });
    await expect(requireEventAccess(other.id, "scan")).resolves.toEqual({
      ok: false,
      code: "FORBIDDEN",
    });

    await expect(
      revokeScanAgent(db, { eventId, staffId: invited.value.id, actor }),
    ).resolves.toMatchObject({ ok: true });
    await expect(requireEventAccess(eventId, "check_in")).resolves.toEqual({
      ok: false,
      code: "FORBIDDEN",
    });
    expect(
      await db.select({ action: auditLog.action }).from(auditLog).orderBy(auditLog.action),
    ).toEqual([{ action: "scan_agent.invited" }, { action: "scan_agent.revoked" }]);
  });

  test("resends only a pending invitation, at most one email a minute, and audits it", async () => {
    const { inviteScanAgent, resendScanAgentInvite, revokeScanAgent } =
      await import("@/features/scan/staff");
    const { emailOutbox } = await import("@/db/schema/email");
    const email = "late-scan-agent@example.test";
    await db.update(events).set({ qrEnabled: true }).where(eq(events.id, eventId));
    const invited = await inviteScanAgent(db, { eventId, email, actor, locale: "fr" });
    if (!invited.ok) throw new Error(invited.code);
    const staffId = invited.value.id;
    const now = new Date("2026-12-17T09:00:10Z");

    await expect(
      resendScanAgentInvite(db, { eventId, staffId, actor, locale: "fr", now }),
    ).resolves.toEqual({ ok: true, value: { queued: true } });
    await expect(
      resendScanAgentInvite(db, {
        eventId,
        staffId,
        actor,
        locale: "fr",
        now: new Date("2026-12-17T09:00:50Z"),
      }),
    ).resolves.toEqual({ ok: true, value: { queued: false } });
    const sent = await db
      .select({ template: emailOutbox.template, toAddress: emailOutbox.toAddress })
      .from(emailOutbox);
    expect(sent).toEqual([
      { template: "scan-agent-invited", toAddress: email },
      { template: "scan-agent-invited", toAddress: email },
    ]);

    const other = await createEvent(db, { qrEnabled: true });
    await expect(
      resendScanAgentInvite(db, { eventId: other.id, staffId, actor, locale: "fr", now }),
    ).resolves.toEqual({ ok: false, code: "NOT_FOUND" });
    await revokeScanAgent(db, { eventId, staffId, actor });
    await expect(
      resendScanAgentInvite(db, { eventId, staffId, actor, locale: "fr", now }),
    ).resolves.toEqual({ ok: false, code: "NOT_FOUND" });

    const agent = await createUser(db, { email: "accepted-agent@example.test" });
    const { user } = await import("@/db/schema/auth");
    await db.update(user).set({ emailVerified: true }).where(eq(user.id, agent.id));
    const accepted = await inviteScanAgent(db, {
      eventId,
      email: "accepted-agent@example.test",
      actor,
      locale: "fr",
    });
    if (!accepted.ok) throw new Error(accepted.code);
    await expect(
      resendScanAgentInvite(db, { eventId, staffId: accepted.value.id, actor, locale: "fr", now }),
    ).resolves.toEqual({ ok: false, code: "NOT_FOUND" });
    expect(
      await db
        .select({ action: auditLog.action })
        .from(auditLog)
        .where(eq(auditLog.action, "scan_agent.reinvited")),
    ).toEqual([{ action: "scan_agent.reinvited" }]);
  });
});

describe("online QR validation", () => {
  async function setupScan(registration: Awaited<ReturnType<typeof register>>) {
    const { encodeBase64Url, signToken } = await import("@/lib/qr/token");
    const { publicEnv } = await import("@/lib/env");
    const pair = await crypto.subtle.generateKey("Ed25519", true, ["sign", "verify"]);
    publicEnv.NEXT_PUBLIC_QR_PUBLIC_KEYS = `test:${encodeBase64Url(new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey)))}`;
    const nonce = "dGVzdA";
    await db
      .update(registrations)
      .set({ qrNonce: nonce })
      .where(eq(registrations.id, registration.id));
    return (overrides: Partial<{ eventId: string; nonce: string }> = {}) =>
      signToken(
        { registrationId: registration.id, eventId, nonce, ...overrides },
        {
          kid: "test",
          privateKey: pair.privateKey,
        },
      );
  }

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
  });
  afterEach(() => vi.useRealTimers());

  test("refuses missing option, wrong event, forged signature, stale nonce, wrong day and cancelled registration", async () => {
    const { scanCheckInAction } = await import("@/features/scan/actions");
    const registration = await register();
    const sign = await setupScan(registration);
    const token = await sign();
    const scan = (value: string, eventDayId = dayIds[1]) =>
      scanCheckInAction(
        {
          eventId,
          token: value,
          eventDayId,
          clientUuid: v7(),
          scannedAt: NOW.toISOString(),
        },
        "fr",
      );
    await expect(scan(token)).resolves.toMatchObject({
      ok: false,
      error: { code: "OPTION_NOT_ACTIVE" },
    });
    const { getScanScreen } = await import("@/features/scan/queries");
    await expect(getScanScreen(eventId, null, "fr")).resolves.toBeNull();
    await db.update(events).set({ qrEnabled: true }).where(eq(events.id, eventId));
    await expect(scan(await sign({ eventId: v7() }))).resolves.toMatchObject({
      ok: false,
      error: { code: "QR_WRONG_EVENT" },
    });
    const [version, kid, payload, signature] = token.split(".");
    const forged = `${version}.${kid}.${payload}.${signature?.startsWith("A") ? "B" : "A"}${signature?.slice(1)}`;
    await expect(scan(forged)).resolves.toMatchObject({ ok: false, error: { code: "QR_INVALID" } });
    await expect(scan(await sign({ nonce: "YQ" }))).resolves.toMatchObject({
      ok: false,
      error: { code: "QR_INVALID" },
    });
    await expect(scan(token, dayIds[0])).resolves.toMatchObject({
      ok: false,
      error: { code: "NOT_EVENT_DAY" },
    });
    await db
      .update(registrations)
      .set({ status: "cancelled", cancelledAt: NOW })
      .where(eq(registrations.id, registration.id));
    await expect(scan(token)).resolves.toMatchObject({
      ok: false,
      error: { code: "REGISTRATION_CANCELLED" },
    });
    expect(await db.select().from(checkIns)).toHaveLength(0);
  });

  test("serializes concurrent devices and returns the original attendance to duplicates", async () => {
    const { scanCheckInAction } = await import("@/features/scan/actions");
    const { inviteScanAgent, revokeScanAgent } = await import("@/features/scan/staff");
    const registration = await register();
    const token = await (await setupScan(registration))();
    const scan = (clientUuid = v7()) =>
      scanCheckInAction(
        {
          eventId,
          token,
          eventDayId: dayIds[1],
          clientUuid,
          scannedAt: NOW.toISOString(),
        },
        "fr",
      );
    await db.update(events).set({ qrEnabled: true }).where(eq(events.id, eventId));
    const agent = await createUser(db, { emailVerified: true });
    state.userId = agent.id;
    await expect(scan()).resolves.toMatchObject({ ok: false, error: { code: "FORBIDDEN" } });
    const invited = await inviteScanAgent(db, { eventId, email: agent.email, actor, locale: "fr" });
    if (!invited.ok) throw new Error(invited.code);
    const same = v7();
    const attempt = await scan(same);
    expect(attempt).toMatchObject({
      ok: true,
      data: { outcome: "valid", name: "Aïcha Mint Ahmed" },
    });
    await expect(scan(same)).resolves.toEqual(attempt);
    await expect(scan()).resolves.toMatchObject({
      ok: true,
      data: {
        outcome: "already_used",
        code: "QR_ALREADY_USED",
        method: "qr",
        at: NOW.toISOString(),
      },
    });
    const other = await register();
    const otherToken = await (await setupScan(other))();
    const attempts = await Promise.all(
      [v7(), v7()].map((clientUuid) =>
        scanCheckInAction(
          {
            eventId,
            token: otherToken,
            eventDayId: dayIds[1],
            clientUuid,
            scannedAt: NOW.toISOString(),
          },
          "fr",
        ),
      ),
    );
    expect(attempts.map((res) => res.ok && res.data.outcome).sort()).toEqual([
      "already_used",
      "valid",
    ]);
    expect(await db.select().from(checkIns)).toHaveLength(2);
    await revokeScanAgent(db, { eventId, staffId: invited.value.id, actor });
    await expect(scan()).resolves.toMatchObject({ ok: false, error: { code: "FORBIDDEN" } });
  });
});

test("an agent's manual validation is audited and organizer tools stay private", async () => {
  const { inviteScanAgent, revokeScanAgent } = await import("@/features/scan/staff");
  const { removeCheckInAction } = await import("@/features/checkin/actions");
  const { getRegistrantsView } = await import("@/features/registrations/registrants");
  const { parseRegistrantFilters } = await import("@/features/registrations/lib/registrants");
  const { GET } = await import("@/app/api/organizer/events/[id]/registrants/export/route");
  const agent = await createUser(db, { emailVerified: true });
  const registration = await register();
  const today = dayIds[1];
  if (!today) throw new Error("Expected the second event day");
  await db.update(events).set({ qrEnabled: true }).where(eq(events.id, eventId));
  const invited = await inviteScanAgent(db, { eventId, email: agent.email, actor, locale: "fr" });
  if (!invited.ok) throw new Error(invited.code);
  state.userId = agent.id;

  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  try {
    const view = { eventId, dayId: today, q: "Aïcha", locale: "fr" as const };
    await expect(getCheckInScreen(view)).resolves.toBeNull();
    await expect(getCheckInScreen({ ...view, scanner: true })).resolves.toMatchObject({
      candidates: [{ firstName: "Aïcha" }],
      questions: [],
      scanAgent: true,
    });
    const body = {
      eventId,
      eventDayId: today,
      registrationId: registration.id,
      override: false,
      clientUuid: v7(),
    };
    await expect(
      checkInAction({ ...body, eventDayId: dayIds[0], override: true }, "fr"),
    ).resolves.toMatchObject({ ok: false, error: { code: "NOT_EVENT_DAY" } });
    const checked = await checkInAction(body, "fr");
    if (!checked.ok) throw new Error(checked.error.code);
    expect(checked.data).toMatchObject({ outcome: "valid", method: "manual" });
    expect(
      await db.select().from(auditLog).where(eq(auditLog.action, "check_in.manual")),
    ).toMatchObject([{ actorId: agent.id, entityId: checked.data.checkInId }]);

    await expect(
      removeCheckInAction({ eventId, checkInId: checked.data.checkInId, reason: null }, "fr"),
    ).resolves.toMatchObject({ ok: false, error: { code: "FORBIDDEN" } });
    await expect(
      walkInAction({ ...body, firstName: "Omar", lastName: "Ba", answers: {} }, "fr"),
    ).resolves.toMatchObject({ ok: false, error: { code: "FORBIDDEN" } });
    await expect(
      getRegistrantsView({
        eventId,
        filters: parseRegistrantFilters({}),
        cursor: null,
        locale: "fr",
      }),
    ).resolves.toBeNull();
    const exported = await GET(
      new Request(
        `https://example.test/api/organizer/events/${eventId}/registrants/export?format=csv&locale=fr`,
      ),
      {
        params: Promise.resolve({ id: eventId }),
      },
    );
    expect(exported.status).toBe(403);

    await revokeScanAgent(db, { eventId, staffId: invited.value.id, actor });
    await expect(getCheckInScreen({ ...view, scanner: true })).resolves.toBeNull();
    await expect(checkInAction(body, "fr")).resolves.toMatchObject({
      ok: false,
      error: { code: "FORBIDDEN" },
    });
  } finally {
    vi.useRealTimers();
  }
});

test("the private scanner manifest projects names only and reports check-in and removal deltas", async () => {
  const { GET } = await import("@/app/api/scan/[eventId]/manifest/route");
  const registration = await register({ answers: { private: "hidden" } });
  await db.update(events).set({ qrEnabled: true }).where(eq(events.id, eventId));
  const path = `http://localhost/api/scan/${eventId}/manifest`;
  const context = { params: Promise.resolve({ eventId }) };
  const get = (query = "") => GET(new Request(path + query), context);
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  try {
    const initial = await get();
    expect(initial.status).toBe(200);
    expect(initial.headers.get("cache-control")).toBe("private, no-store");
    const manifest = await initial.json();
    expect(manifest.registrations).toEqual([
      {
        id: registration.id,
        nonce: registration.qrNonce,
        status: "confirmed",
        name: "Aïcha Mint Ahmed",
        used: [],
      },
    ]);

    const inserted = await checkIn(db, attempt(registration.id));
    if (!inserted.ok) throw new Error(inserted.code);
    const delta = await (await get(`?cursor=${manifest.cursor}`)).json();
    expect(delta.registrations).toMatchObject([
      { id: registration.id, used: [{ dayId: dayIds[1] }] },
    ]);

    await removeCheckIn(db, {
      eventId,
      checkInId: inserted.checkIn.id,
      actor,
      reason: "Correction",
      now: NOW,
    });
    const removed = await (await get(`?cursor=${delta.cursor}`)).json();
    expect(removed.registrations).toMatchObject([{ id: registration.id, used: [] }]);
    expect((await (await get(`?cursor=${removed.cursor}`)).json()).registrations).toEqual([]);
  } finally {
    vi.useRealTimers();
  }
});

describe("offline scanner sync", () => {
  let dayId: string;
  let deviceId: string;

  beforeEach(async () => {
    const selected = dayIds[1];
    if (!selected) throw new Error("Expected the second event day");
    dayId = selected;
    deviceId = v7();
    await db.update(events).set({ qrEnabled: true }).where(eq(events.id, eventId));
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
  });
  afterEach(() => vi.useRealTimers());

  function offlineAttempt(registrationId: string, scannedAt = NOW.toISOString()) {
    return {
      clientUuid: v7(),
      eventDayId: dayId,
      deviceId,
      registrationId,
      scannedAt,
      method: "manual",
    };
  }

  const context = () => ({ params: Promise.resolve({ eventId }) });
  async function send(attempts: unknown[]) {
    const { POST } = await import("@/app/api/scan/[eventId]/sync/route");
    const url = `http://localhost/api/scan/${eventId}/sync`;
    return POST(
      new Request(url, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Scanner-Account": state.userId },
        body: JSON.stringify({ attempts, cursor: null }),
      }),
      context(),
    );
  }

  test("counts one attendance, gives it to the earlier scan and safely replays both devices", async () => {
    const registration = await register();
    const later = offlineAttempt(registration.id);
    const earlier = {
      ...offlineAttempt(registration.id, "2026-11-21T09:50:00.000Z"),
      deviceId: v7(),
    };
    const first = await send([later]);
    expect(first.status).toBe(200);
    expect((await first.json()).results).toEqual([
      { clientUuid: later.clientUuid, outcome: "synced" },
    ]);
    expect((await (await send([earlier])).json()).results).toEqual([
      { clientUuid: earlier.clientUuid, outcome: "synced" },
    ]);

    const replay = await (await send([later, earlier])).json();
    expect(replay.results).toEqual([
      {
        clientUuid: later.clientUuid,
        outcome: "duplicate",
        at: earlier.scannedAt,
        method: "manual",
      },
      { clientUuid: earlier.clientUuid, outcome: "synced" },
    ]);
    const { checkInDuplicates } = await import("@/db/schema/checkins");
    const live = await db.select().from(checkIns);
    expect(live).toMatchObject([{ clientUuid: earlier.clientUuid, deviceId: earlier.deviceId }]);
    expect(await db.select().from(checkInDuplicates)).toMatchObject([
      { clientUuid: later.clientUuid, deviceId: later.deviceId, winningCheckInId: live[0]?.id },
    ]);
    expect(replay.manifest.registrations).toMatchObject([
      { id: registration.id, used: [{ dayId, method: "manual" }] },
    ]);

    const { getEventOverview } = await import("@/features/registrations/registrants");
    const { GET: exportReport } =
      await import("@/app/api/organizer/events/[id]/registrants/export/route");
    await expect(getEventOverview(eventId, "fr")).resolves.toMatchObject({ duplicateScans: 1 });
    const report = await exportReport(
      new Request(
        `http://localhost/api/organizer/events/${eventId}/registrants/export?format=csv&locale=fr`,
      ),
      { params: Promise.resolve({ id: eventId }) },
    );
    const [header, row] = (await report.text()).trim().split("\r\n");
    expect(header).toMatch(/,\[export\.duplicateScans\]$/);
    expect(row).toMatch(/,1$/);
  });

  test("returns per-item failures and saves the rest of a mixed batch once", async () => {
    const cancelled = await register({ status: "cancelled", cancelledAt: new Date("2026-11-20") });
    const valid = await register();
    const attempts = [
      offlineAttempt(cancelled.id),
      offlineAttempt(v7()),
      { ...offlineAttempt(valid.id), scannedAt: "tomorrow" },
      offlineAttempt(valid.id, "2026-11-21T10:05:01Z"),
      offlineAttempt(valid.id),
    ];
    const response = await send(attempts);
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    const results = (await response.json()).results;
    expect(results).toEqual([
      { clientUuid: attempts[0]?.clientUuid, outcome: "rejected", code: "REGISTRATION_CANCELLED" },
      { clientUuid: attempts[1]?.clientUuid, outcome: "rejected", code: "QR_INVALID" },
      { clientUuid: attempts[2]?.clientUuid, outcome: "rejected", code: "VALIDATION_FAILED" },
      { clientUuid: attempts[3]?.clientUuid, outcome: "rejected", code: "NOT_EVENT_DAY" },
      { clientUuid: attempts[4]?.clientUuid, outcome: "synced" },
    ]);
    expect((await (await send(attempts)).json()).results).toEqual(results);
    expect(await db.select().from(checkIns)).toHaveLength(1);
    expect(
      await db.select().from(auditLog).where(eq(auditLog.action, "check_in.manual")),
    ).toHaveLength(1);
  });

  test("a late queue sync records the scan without delivering an expired manifest", async () => {
    const registration = await register();
    const attempt = offlineAttempt(registration.id);
    vi.setSystemTime(new Date("2026-11-25T10:00:00Z"));
    const { GET } = await import("@/app/api/scan/[eventId]/manifest/route");
    const request = new Request(`http://localhost/api/scan/${eventId}/manifest`);
    expect((await GET(request, context())).status).toBe(403);
    const response = await (await send([attempt])).json();
    expect(response.manifest.registrations).toEqual([]);
    expect(response.results).toEqual([{ clientUuid: attempt.clientUuid, outcome: "synced" }]);
    expect(await db.select().from(checkIns)).toHaveLength(1);
  });

  test("two authorized agents syncing in parallel keep one attendance and one duplicate", async () => {
    const { inviteScanAgent } = await import("@/features/scan/staff");
    const agents = await Promise.all([
      createUser(db, { emailVerified: true }),
      createUser(db, { emailVerified: true }),
    ]);
    for (const agent of agents)
      expect(
        (await inviteScanAgent(db, { eventId, actor, email: agent.email, locale: "fr" })).ok,
      ).toBe(true);
    const registration = await register();
    const [first, second] = [
      offlineAttempt(registration.id),
      { ...offlineAttempt(registration.id), deviceId: v7() },
    ];
    const { syncScans } = await import("@/features/scan/sync");
    await Promise.all(
      agents.map((agent, index) =>
        syncScans(db, {
          eventId,
          actor: { userId: agent.id, role: "user", scanAgent: true },
          cursor: null,
          attempts: [index === 0 ? first : second],
          receivedAt: NOW,
          publicKeys: "",
        }),
      ),
    );
    const { checkInDuplicates } = await import("@/db/schema/checkins");
    expect(await db.select().from(checkIns)).toMatchObject([{ clientUuid: first.clientUuid }]);
    expect(await db.select().from(checkInDuplicates)).toMatchObject([
      { clientUuid: second.clientUuid },
    ]);
  });

  test("denies both endpoints to a revoked agent", async () => {
    const { inviteScanAgent, revokeScanAgent } = await import("@/features/scan/staff");
    const { GET } = await import("@/app/api/scan/[eventId]/manifest/route");
    const agent = await createUser(db, { emailVerified: true });
    const grant = await inviteScanAgent(db, { eventId, actor, email: agent.email, locale: "fr" });
    if (!grant.ok) throw new Error(grant.code);
    const request = new Request(`http://localhost/api/scan/${eventId}/manifest`);
    state.userId = agent.id;
    expect((await GET(request, context())).status).toBe(200);
    expect((await send([])).status).toBe(200);

    await revokeScanAgent(db, { eventId, actor, staffId: grant.value.id });
    expect((await GET(request, context())).status).toBe(403);
    expect((await send([])).status).toBe(403);
  });
});
