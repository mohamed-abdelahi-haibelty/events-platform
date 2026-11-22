import { randomUUID } from "node:crypto";
import { asc, eq } from "drizzle-orm";
import { afterAll, afterEach, beforeEach, describe, expect, inject, test, vi } from "vitest";

import { auditLog } from "@/db/schema/audit";
import { cardTemplateResends } from "@/db/schema/card-template-resends";
import { cardTemplates } from "@/db/schema/card-templates";
import { checkIns } from "@/db/schema/checkins";
import { emailOutbox } from "@/db/schema/email";
import { notifications } from "@/db/schema/notifications";
import { eventDays, events } from "@/db/schema/events";
import { registrations } from "@/db/schema/registrations";
import { DEFAULT_CARD_DESIGN } from "@/features/cards/lib/template";
import type * as SessionModule from "@/lib/authz/session";
import type * as OutboxModule from "@/lib/email/outbox";
import { PRIVACY_POLICY_VERSION } from "@/lib/config";
import { publicEnv } from "@/lib/env";
import { parsePublicKeys, verifyToken } from "@/lib/qr/token";

import { createTestDatabase } from "../helpers/db";
import { createEvent, createOrganizer, createUser } from "../helpers/factories";

const state = vi.hoisted(() => {
  process.env.APP_ENV = "test";
  process.env.BETTER_AUTH_SECRET = "integration-registration-cards-secret-32ch";
  return { userId: "", role: "user" as "user" | "admin", failApprovalEmail: false };
});
vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ connection: async () => undefined, after: vi.fn() }));
vi.mock("next-intl/server", () => ({ getTranslations: async () => (key: string) => key }));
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
vi.mock("@/lib/email/outbox", async (original) => {
  const actual = await original<typeof OutboxModule>();
  return {
    ...actual,
    enqueue: (...args: Parameters<typeof actual.enqueue>) => {
      if (state.failApprovalEmail && args[1] === "card-template-approved")
        throw new Error("Fixture: refuse approval email");
      return actual.enqueue(...args);
    },
  };
});
const database = createTestDatabase(inject("databaseName"));
vi.mock("@/db", () => ({
  get db() {
    return database.db;
  },
}));
const { saveCardTemplateAction } = await import("@/features/cards/actions");
const reviewActions = await import("@/features/cards/review-actions");
const { getCardByToken, listOwnCards } = await import("@/features/cards/queries");
const { seedCardTemplates } = await import("@/features/cards/seed");
const { GET } = await import("@/app/api/cards/[cardToken]/qr.png/route");
const { generateCardToken, generateQrNonce } =
  await import("@/features/registrations/lib/card-token");

const BEFORE = new Date("2026-11-20T09:00Z");
const db = database.db;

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
      sharedProfile: { first_name: "سارة", last_name: "Al Harbi" },
      consentPolicyVersion: PRIVACY_POLICY_VERSION,
      consentedAt: BEFORE,
      cardToken: generateCardToken(),
      qrNonce: generateQrNonce(),
      createdBy: userId,
      ...overrides,
    })
    .returning();
  if (!row) throw new Error("Registration fixture was not inserted");
  return row;
}

async function fixture(qrEnabled: boolean, timing: Partial<typeof events.$inferInsert> = {}) {
  const organizer = await createOrganizer(db, { name: "Comedy Pod", logoPublicId: null });
  const event = await createEvent(
    db,
    {
      organizerId: organizer.id,
      status: "published",
      qrEnabled,
      venueName: "Mukhraj 8",
      ...timing,
    },
    { translations: [{ locale: "fr", title: "English Night" }] },
  );
  const person = await createUser(db);
  return { event, person, organizer, registration: await register(event.id, person.id) };
}

beforeEach(async () => {
  await database.reset();
  await seedCardTemplates(db);
  state.userId = "";
  state.role = "user";
});
afterAll(() => database.close());

describe("standard template", () => {
  test("is seeded once, approved, with both logo slots", async () => {
    await seedCardTemplates(db);
    const rows = await db.select().from(cardTemplates);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ kind: "standard", status: "approved", organizerId: null });
    expect(rows[0]?.config).toMatchObject({ logoSlots: { platform: true, organizer: true } });
  });

  test("a second standard template is refused by the database", async () => {
    await expect(
      db.insert(cardTemplates).values({
        kind: "standard",
        name: "Other",
        config: {
          layout: "standard",
          palette: "citron",
          logoSlots: { platform: true, organizer: true },
        },
        status: "approved",
      }),
    ).rejects.toThrow();
  });
});

describe("template editing", () => {
  test("only administrators can create organizer drafts or edit the standard template", async () => {
    const { event, person } = await fixture(true, { customCardEnabled: true });
    const [standard] = await db.select().from(cardTemplates).limit(1);
    if (!standard) throw new Error("Missing standard template fixture");
    const customInput = {
      id: null,
      organizerId: event.organizerId,
      name: "Turquoise",
      config: DEFAULT_CARD_DESIGN,
    };
    const standardInput = {
      id: standard.id,
      organizerId: null,
      name: standard.name,
      config: { ...DEFAULT_CARD_DESIGN, kind: "standard", showAgencyLogo: true },
    };

    state.userId = person.id;
    expect(await saveCardTemplateAction(customInput, "fr")).toMatchObject({
      ok: false,
      error: { code: "FORBIDDEN" },
    });
    expect(await saveCardTemplateAction(standardInput, "fr")).toMatchObject({
      ok: false,
      error: { code: "FORBIDDEN" },
    });
    state.userId = (await createUser(db, { role: "admin" })).id;
    state.role = "admin";
    expect(await saveCardTemplateAction(customInput, "fr")).toMatchObject({ ok: true });
    expect(await saveCardTemplateAction(standardInput, "fr")).toMatchObject({ ok: true });
    expect(await db.select().from(cardTemplates)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          kind: "standard",
          config: standardInput.config,
          status: "approved",
        }),
        expect.objectContaining({ kind: "custom", config: customInput.config, status: "draft" }),
      ]),
    );
    expect(
      await db.select({ action: auditLog.action, actorId: auditLog.actorId }).from(auditLog),
    ).toEqual(
      expect.arrayContaining([
        { action: "card_template.created", actorId: state.userId },
        { action: "card_template.edited", actorId: state.userId },
      ]),
    );
  });
});

describe("organizer review", () => {
  test("only the event owner can approve the reviewed revision; approval and assignment are atomic", async () => {
    const { event, person, organizer } = await fixture(true, { customCardEnabled: true });
    const admin = await createUser(db, { role: "admin" });
    state.userId = admin.id;
    state.role = "admin";
    const draft = await saveCardTemplateAction(
      {
        id: null,
        organizerId: organizer.id,
        name: "Review only",
        config: DEFAULT_CARD_DESIGN,
      },
      "fr",
    );
    if (!draft.ok) throw new Error("Draft could not be saved");
    const templateId = draft.data.id;
    const sent = await reviewActions.sendCardTemplateForReviewAction(
      { eventId: event.id, templateId },
      "fr",
    );
    if (!sent.ok) throw new Error(`Template could not be sent for review: ${sent.error.code}`);
    expect(
      (await db.select().from(events).where(eq(events.id, event.id)))[0]?.cardTemplateId,
    ).toBeNull();
    const approval = { eventId: event.id, reviewId: sent.data.reviewId, decision: "approve" };
    const { event: unrelated } = await fixture(true, { customCardEnabled: true });
    expect(
      await reviewActions.assignCardTemplateAction({ eventId: unrelated.id, templateId }, "fr"),
    ).toMatchObject({ ok: false });
    expect(
      await saveCardTemplateAction(
        {
          id: templateId,
          organizerId: organizer.id,
          name: "Changed after sending",
          config: DEFAULT_CARD_DESIGN,
        },
        "fr",
      ),
    ).toMatchObject({ ok: false, error: { code: "INVALID_TRANSITION" } });

    state.role = "user";
    state.userId = person.id;
    expect(await reviewActions.decideCardTemplateAction(approval, "fr")).toMatchObject({
      ok: false,
    });
    state.userId = organizer.ownerUserId;
    expect(
      await reviewActions.decideCardTemplateAction(
        {
          ...approval,
          decision: "request_changes",
          comment: "Please use the darker green.",
        },
        "fr",
      ),
    ).toMatchObject({ ok: true });
    expect(await reviewActions.decideCardTemplateAction(approval, "fr")).toMatchObject({
      ok: false,
    });

    state.role = "admin";
    state.userId = admin.id;
    const resubmitted = await reviewActions.sendCardTemplateForReviewAction(
      { eventId: event.id, templateId },
      "fr",
    );
    if (!resubmitted.ok) throw new Error("Template could not be resubmitted");
    state.role = "user";
    state.userId = organizer.ownerUserId;
    expect(await reviewActions.decideCardTemplateAction(approval, "fr")).toMatchObject({
      ok: false,
    });
    const currentApproval = { ...approval, reviewId: resubmitted.data.reviewId };
    state.failApprovalEmail = true;
    try {
      expect(await reviewActions.decideCardTemplateAction(currentApproval, "fr")).toMatchObject({
        ok: false,
        error: { code: "UNEXPECTED" },
      });
    } finally {
      state.failApprovalEmail = false;
    }
    expect(
      (await db.select().from(events).where(eq(events.id, event.id)))[0]?.cardTemplateId,
    ).toBeNull();
    expect(
      (await db.select().from(cardTemplates).where(eq(cardTemplates.id, templateId)))[0]?.status,
    ).toBe("draft");
    const rolledBack = await db
      .select({ action: auditLog.action })
      .from(auditLog)
      .where(eq(auditLog.entityId, templateId));
    expect(rolledBack.map(({ action }) => action)).not.toContain("card_template.approved");
    expect(rolledBack.map(({ action }) => action)).not.toContain("card_template.assigned");
    expect(await reviewActions.decideCardTemplateAction(currentApproval, "fr")).toMatchObject({
      ok: true,
    });
    const [assigned] = await db.select().from(events).where(eq(events.id, event.id));
    const [approved] = await db
      .select()
      .from(cardTemplates)
      .where(eq(cardTemplates.id, templateId));
    expect(assigned?.cardTemplateId).toBe(templateId);
    expect(approved).toMatchObject({ status: "approved", approvedBy: organizer.ownerUserId });
    const entries = await db.select().from(auditLog).where(eq(auditLog.entityId, templateId));
    expect(entries.map((entry) => entry.action)).toEqual(
      expect.arrayContaining([
        "card_template.sent_for_review",
        "card_template.changes_requested",
        "card_template.approved",
        "card_template.assigned",
      ]),
    );
    const messages = await db.select({ template: emailOutbox.template }).from(emailOutbox);
    expect(messages.map((row) => row.template).sort()).toEqual([
      "card-template-approved",
      "card-template-ready-for-review",
      "card-template-ready-for-review",
    ]);

    const notices = await db.select().from(notifications);
    expect(notices).toHaveLength(3);
    expect(notices).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          userId: organizer.ownerUserId,
          category: "org_actions",
          url: `/fr/organizer/events/${event.id}/card-template`,
          dedupeKey: `card-template-approved:${resubmitted.data.reviewId}`,
        }),
        expect.objectContaining({
          userId: organizer.ownerUserId,
          category: "org_actions",
          dedupeKey: `card-template-ready-for-review:${resubmitted.data.reviewId}`,
        }),
      ]),
    );

    state.role = "admin";
    state.userId = admin.id;
    const reuse = await createEvent(db, { organizerId: organizer.id, customCardEnabled: true });
    expect(
      await reviewActions.assignCardTemplateAction({ eventId: reuse.id, templateId }, "fr"),
    ).toMatchObject({ ok: true });
    expect((await db.select().from(events).where(eq(events.id, reuse.id)))[0]?.cardTemplateId).toBe(
      templateId,
    );
    expect(
      await reviewActions.assignCardTemplateAction({ eventId: unrelated.id, templateId }, "fr"),
    ).toMatchObject({ ok: false });
  });
});

describe("updated card emails", () => {
  test("the daily batch advances a stored cursor and skips registrations after the request", async () => {
    const { event } = await fixture(true);
    const old = new Date("2026-11-18T11:00:00Z");
    const first = await register(event.id, (await createUser(db)).id, { createdAt: old });
    const remaining = await createUser(db);
    const second = await register(event.id, remaining.id, { createdAt: old });
    await register(event.id, (await createUser(db)).id, {
      createdAt: new Date("2026-11-21T11:00:00Z"),
    });
    await db
      .insert(cardTemplateResends)
      .values({ eventId: event.id, requestedAt: BEFORE, cursor: first.id });
    const { queuePendingCardResends } = await import("@/features/cards/resend-service");
    expect(await queuePendingCardResends(db)).toEqual({ queued: 1 });
    expect(await queuePendingCardResends(db)).toEqual({ queued: 0 });
    const outbox = await db.select().from(emailOutbox);
    expect(outbox).toHaveLength(1);
    expect(outbox[0]).toMatchObject({
      toAddress: remaining.email,
      dedupeKey: `registration-card-updated:${second.id}`,
    });
    expect((await db.select().from(cardTemplateResends))[0]).toMatchObject({
      cursor: second.id,
      completedAt: expect.any(Date),
    });
  });

  test("the organizer can queue only one update per event, for then-confirmed recipients", async () => {
    const { event, person, organizer, registration } = await fixture(true, {
      customCardEnabled: true,
    });
    const [design] = await db
      .insert(cardTemplates)
      .values({
        kind: "custom",
        organizerId: organizer.id,
        name: "Approved design",
        config: DEFAULT_CARD_DESIGN,
        status: "approved",
        approvedBy: organizer.ownerUserId,
      })
      .returning();
    if (!design) throw new Error("Missing approved fixture");
    await db.update(events).set({ cardTemplateId: design.id }).where(eq(events.id, event.id));
    const second = await createUser(db, { locale: "ar" });
    await register(event.id, second.id);
    const cancelled = await createUser(db);
    await register(event.id, cancelled.id, { status: "cancelled", cancelledAt: BEFORE });
    state.userId = person.id;
    expect(await reviewActions.resendCardsAction({ eventId: event.id }, "fr")).toMatchObject({
      ok: false,
    });
    state.userId = organizer.ownerUserId;
    const results = await Promise.all(
      [1, 2].map(() => reviewActions.resendCardsAction({ eventId: event.id }, "fr")),
    );
    expect(results.every((result) => result.ok)).toBe(true);
    await register(event.id, (await createUser(db)).id);
    const { queuePendingCardResends } = await import("@/features/cards/resend-service");
    expect(await queuePendingCardResends(db)).toEqual({ queued: 0 });
    const rows = await db
      .select()
      .from(emailOutbox)
      .where(eq(emailOutbox.template, "registration-card-updated"));
    expect(rows.map((row) => row.toAddress).sort()).toEqual([person.email, second.email].sort());
    expect(rows.every((row) => row.priority === 4)).toBe(true);
    expect(rows.find((row) => row.toAddress === person.email)?.payload).toEqual({
      eventTitle: "English Night",
      cardUrl: new URL(`/fr/cards/${registration.cardToken}`, publicEnv.NEXT_PUBLIC_APP_URL).href,
    });
    expect(
      await db.select().from(auditLog).where(eq(auditLog.action, "card_template.resend_requested")),
    ).toHaveLength(1);
  });
});

describe("getCardByToken", () => {
  test.each(["qr", "manual", "walk_in"] as const)(
    "returns only the current live check-in time for %s attendance",
    async (method) => {
      const firstAt = new Date("2026-11-20T16:47Z");
      const secondAt = new Date("2026-11-21T16:55Z");
      const { event, person, registration } = await fixture(method === "qr", {
        startsAt: new Date("2026-11-20T16:00Z"),
        endsAt: new Date("2026-11-21T19:00Z"),
        timezone: "Asia/Riyadh",
      });
      const [first, second] = await db
        .select({ id: eventDays.id })
        .from(eventDays)
        .where(eq(eventDays.eventId, event.id))
        .orderBy(asc(eventDays.dayDate));
      if (!first || !second) throw new Error("Expected two fixture days");
      const card =
        method === "walk_in"
          ? await register(event.id, person.id, { userId: null, source: "walk_in" })
          : registration;
      const deviceId = "fixture-scan-device";
      const actorId = event.createdBy;
      const clientUuid = randomUUID();
      const [attendance] = await db
        .insert(checkIns)
        .values({
          registrationId: card.id,
          eventDayId: first.id,
          method,
          checkedInAt: firstAt,
          checkedInBy: actorId,
          deviceId,
          clientUuid,
        })
        .returning({ id: checkIns.id });
      if (!attendance) throw new Error("Expected a fixture check-in");

      const read = (now: Date) => getCardByToken(card.cardToken, "fr", now);
      const firstDay = new Date("2026-11-20T20:59:59Z");
      const stamped = await read(firstDay);
      expect(stamped).toMatchObject({ state: "checked_in", checkedInAt: firstAt });
      expect(Boolean(stamped?.qrToken)).toBe(method === "qr");
      const assertPrivate = (payload: unknown) => {
        const json = JSON.stringify(payload);
        expect(json).not.toMatch(
          /method|actorId|checkedInBy|deviceId|clientUuid|eventDayId|receivedAt/i,
        );
        for (const value of [actorId, deviceId, clientUuid, attendance.id, secondAt.toISOString()])
          expect(json).not.toContain(value);
      };
      assertPrivate(stamped);
      state.userId = person.id;
      const own = await listOwnCards("fr", firstDay);
      expect(own).toHaveLength(1);
      expect(own[0]?.checkedInAt).toEqual(method === "walk_in" ? null : firstAt);
      assertPrivate(own);

      const secondDay = new Date("2026-11-21T16:57Z");
      expect(await read(secondDay)).toMatchObject({
        state: method === "qr" ? "valid" : "no_qr",
        checkedInAt: null,
      });
      await db.insert(checkIns).values({
        registrationId: card.id,
        eventDayId: second.id,
        method,
        checkedInAt: secondAt,
        checkedInBy: actorId,
        clientUuid: randomUUID(),
      });
      const secondCard = await read(secondDay);
      expect(secondCard).toMatchObject({ state: "checked_in", checkedInAt: secondAt });
      expect(JSON.stringify(secondCard)).not.toContain(firstAt.toISOString());
      expect(await read(new Date("2026-11-21T21:00Z"))).toMatchObject({
        state: "past",
        checkedInAt: null,
      });
      await db
        .update(checkIns)
        .set({ removedAt: firstDay, removedBy: actorId })
        .where(eq(checkIns.id, attendance.id));
      expect((await read(firstDay))?.checkedInAt).toBeNull();
    },
  );

  test("returns the card by its token, with a signed QR when the event has the option", async () => {
    const { event, registration } = await fixture(true);
    const card = await getCardByToken(registration.cardToken, "fr", BEFORE);
    expect(card).toMatchObject({
      state: "valid",
      firstName: "سارة",
      lastName: "Al Harbi",
      organizer: { name: "Comedy Pod" },
      event: { title: "English Night", venue: "Mukhraj 8" },
      template: { logoSlots: { platform: true, organizer: true } },
    });
    const verified = await verifyToken(
      card?.qrToken,
      parsePublicKeys(publicEnv.NEXT_PUBLIC_QR_PUBLIC_KEYS),
    );
    expect(verified).toMatchObject({
      ok: true,
      payload: { registrationId: registration.id, eventId: event.id, nonce: registration.qrNonce },
    });
  });

  test("each registration gets its own QR", async () => {
    const { event, registration } = await fixture(true);
    const other = await register(event.id, (await createUser(db)).id);
    const [a, b] = await Promise.all([
      getCardByToken(registration.cardToken, "fr", BEFORE),
      getCardByToken(other.cardToken, "fr", BEFORE),
    ]);
    expect(a?.qrToken).toBeTruthy();
    expect(a?.qrToken).not.toBe(b?.qrToken);
  });

  test("no QR without the option; turning it on shows the QR on the next view", async () => {
    const { event, registration } = await fixture(false);
    expect(await getCardByToken(registration.cardToken, "fr", BEFORE)).toMatchObject({
      state: "no_qr",
      qrToken: null,
    });
    await db.update(events).set({ qrEnabled: true }).where(eq(events.id, event.id));
    expect((await getCardByToken(registration.cardToken, "fr", BEFORE))?.state).toBe("valid");
  });

  test("a cancelled registration's card shows no QR", async () => {
    const { registration } = await fixture(true);
    await db
      .update(registrations)
      .set({ status: "cancelled", cancelledAt: BEFORE })
      .where(eq(registrations.id, registration.id));
    expect(await getCardByToken(registration.cardToken, "fr", BEFORE)).toMatchObject({
      state: "cancelled",
      qrToken: null,
    });
  });

  test("an unknown or malformed token finds nothing", async () => {
    await fixture(true);
    expect(await getCardByToken(generateCardToken(), "fr", BEFORE)).toBeNull();
    expect(await getCardByToken("not a token", "fr", BEFORE)).toBeNull();
    expect(await getCardByToken("' or 1=1 --", "fr", BEFORE)).toBeNull();
  });

  test("the lookup is an index scan on the unique card token, never a table scan", async () => {
    const plan = await db.execute<{ "QUERY PLAN": string }>(
      `explain select id from registrations where card_token = 'AAAAAAAAAAAAAAAAAAAAAA'`,
    );
    const text = plan.rows.map((row) => row["QUERY PLAN"]).join("\n");
    expect(text).toMatch(/Index/);
    expect(text).not.toMatch(/Seq Scan/);
  });

  test("issued cards follow approval, assignment and active-option changes", async () => {
    const { event, registration, person } = await fixture(true);
    const standardDesign = { ...DEFAULT_CARD_DESIGN, kind: "standard", showAgencyLogo: true };
    await db
      .update(cardTemplates)
      .set({ config: standardDesign })
      .where(eq(cardTemplates.kind, "standard"));
    const [custom] = await db
      .insert(cardTemplates)
      .values({
        kind: "custom",
        organizerId: event.organizerId,
        name: "Custom",
        config: DEFAULT_CARD_DESIGN,
        status: "draft",
      })
      .returning();
    if (!custom) throw new Error("Missing custom template fixture");
    const view = () => getCardByToken(registration.cardToken, "fr", BEFORE);
    expect((await view())?.template).toEqual(standardDesign);
    await db.update(events).set({ cardTemplateId: custom.id }).where(eq(events.id, event.id));
    await db
      .update(cardTemplates)
      .set({ status: "approved", approvedBy: event.createdBy })
      .where(eq(cardTemplates.id, custom.id));
    expect((await view())?.template).toEqual(standardDesign);
    await db.update(events).set({ customCardEnabled: true }).where(eq(events.id, event.id));
    expect((await view())?.template).toEqual(DEFAULT_CARD_DESIGN);
    state.userId = person.id;
    expect((await listOwnCards("fr", BEFORE))[0]).toMatchObject({
      cardColors: DEFAULT_CARD_DESIGN.colors,
    });
    await db.update(events).set({ customCardEnabled: false }).where(eq(events.id, event.id));
    expect((await view())?.template).toEqual(standardDesign);
  });
});

describe("listOwnCards", () => {
  test("lists only the caller's cards, newest first; nothing without a session", async () => {
    const { event, person, registration } = await fixture(true);
    await register(event.id, (await createUser(db)).id);
    expect(await listOwnCards("fr")).toEqual([]);
    state.userId = person.id;
    const cards = await listOwnCards("fr");
    expect(cards).toEqual([
      expect.objectContaining({
        cardToken: registration.cardToken,
        status: "confirmed",
        title: "English Night",
      }),
    ]);
  });
});

describe("GET /api/cards/[cardToken]/qr.png", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(BEFORE);
  });
  afterEach(() => vi.useRealTimers());

  const fetchQr = (cardToken: string) =>
    GET(new Request(`http://localhost:3000/api/cards/${cardToken}/qr.png`), {
      params: Promise.resolve({ cardToken }),
    });

  test("serves a private PNG for a confirmed registration of a QR event", async () => {
    const { registration } = await fixture(true);
    const response = await fetchQr(registration.cardToken);
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("image/png");
    expect(response.headers.get("cache-control")).toMatch(/^private/);
    const bytes = new Uint8Array(await response.arrayBuffer());
    expect(Array.from(bytes.slice(1, 4))).toEqual([80, 78, 71]); // "PNG"
  });

  test("nothing for an event without the option, a cancelled registration or a wrong token", async () => {
    const plain = await fixture(false);
    expect((await fetchQr(plain.registration.cardToken)).status).toBe(404);

    const { registration } = await fixture(true);
    await db
      .update(registrations)
      .set({ status: "cancelled", cancelledAt: new Date() })
      .where(eq(registrations.id, registration.id));
    const cancelled = await fetchQr(registration.cardToken);
    expect(cancelled.status).toBe(404);
    expect(cancelled.headers.get("cache-control")).toBe("private, no-store");

    expect((await fetchQr(generateCardToken())).status).toBe(404);
    expect((await fetchQr("../../etc/passwd")).status).toBe(404);
  });
});
