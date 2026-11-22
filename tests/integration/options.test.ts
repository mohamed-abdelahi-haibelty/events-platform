import { and, eq } from "drizzle-orm";
import type * as AuditModule from "@/lib/audit";
import type * as SessionModule from "@/lib/authz/session";
import { beforeEach, describe, expect, inject, test, vi } from "vitest";

import { cardArtworkSubmissions } from "@/db/schema/card-artwork-submissions";
import { cardTemplates } from "@/db/schema/card-templates";
import { DEFAULT_CARD_DESIGN } from "@/features/cards/lib/template";
import { auditLog } from "@/db/schema/audit";
import { emailOutbox } from "@/db/schema/email";
import { notifications } from "@/db/schema/notifications";
import { events } from "@/db/schema/events";
import { optionRequestEvents, optionRequests } from "@/db/schema/options";
import { hasOption } from "@/features/options/lib/has-option";

import { createTestDatabase } from "../helpers/db";
import { createEvent, createOrganizer, createUser } from "../helpers/factories";

const state = vi.hoisted(() => {
  process.env.APP_ENV = "test";
  process.env.BETTER_AUTH_SECRET = "integration-options-secret-32-chars!!";
  return { userId: "", role: "user" as "user" | "admin", failAudit: false };
});
vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({
  connection: async () => undefined,
  after: (task: () => unknown) => task(),
}));
vi.mock("next/cache", () => ({ updateTag: vi.fn() }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ cookie: "hec.session_token=fixture" }),
}));
vi.mock("@/lib/auth/server", () => ({ auth: {} }));
vi.mock("@/lib/email/kick", () => ({ kickOutbox: vi.fn() }));
vi.mock("@/lib/analytics/server", () => ({ trackServer: vi.fn() }));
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

const service = await import("@/features/options/service");
const {
  requestOptionAction,
  organizerOptionDecisionAction,
  sendQuoteAction,
  recordPaymentAction,
  adminOptionDecisionAction,
} = await import("@/features/options/actions");

const db = database.db;
const NOW = new Date("2026-11-19T10:00:00Z");
let ownerId: string;
let adminId: string;
let eventId: string;
const asOrganizer = () => Object.assign(state, { userId: ownerId, role: "user" as const });
const asAdmin = () => Object.assign(state, { userId: adminId, role: "admin" as const });
const organizer = () => ({ userId: ownerId, role: "organizer" as const });
const admin = () => ({ userId: adminId, role: "admin" as const });

beforeEach(async () => {
  await database.reset();
  Object.assign(state, { userId: "", role: "user", failAudit: false });
  ownerId = (await createUser(db, { locale: "fr" })).id;
  adminId = (await createUser(db, { role: "admin" })).id;
  const org = await createOrganizer(db, { ownerUserId: ownerId });
  eventId = (
    await createEvent(db, {
      organizerId: org.id,
      createdBy: ownerId,
      status: "published",
      sourceLabel: null,
    })
  ).id;
});

async function flags() {
  const [row] = await db
    .select({ qrEnabled: events.qrEnabled, customCardEnabled: events.customCardEnabled })
    .from(events)
    .where(eq(events.id, eventId));
  if (!row) throw new Error("event missing");
  return row;
}

async function requestAt(status: "requested" | "quoted" | "accepted" | "paid" | "active") {
  const requested = await service.requestOption(db, {
    eventId,
    option: "qr_scan",
    note: "Environ 300 personnes",
    actor: organizer(),
  });
  if (!requested.ok) throw new Error(requested.code);
  const requestId = requested.value.requestId;
  const steps = ["quoted", "accepted", "paid", "active"] as const;
  for (const step of steps.slice(0, steps.indexOf(status as (typeof steps)[number]) + 1)) {
    const result =
      step === "quoted"
        ? await service.sendQuote(db, {
            requestId,
            amount: 1_500_000,
            currency: "MRU",
            validUntil: "2026-12-01",
            note: null,
            actor: admin(),
            now: NOW,
          })
        : step === "accepted"
          ? await service.respondToQuote(db, {
              requestId,
              eventId,
              decision: "accept",
              actor: organizer(),
              now: NOW,
            })
          : step === "paid"
            ? await service.recordPayment(db, {
                requestId,
                paymentDate: "2026-11-19",
                method: "Virement",
                invoiceNumber: "HEC-2026-0012",
                invoice: null,
                activate: false,
                actor: admin(),
                now: NOW,
              })
            : await service.activateOption(db, { requestId, actor: admin(), now: NOW });
    if (!result.ok) throw new Error(`${step}: ${result.code}`);
  }
  return requestId;
}

async function statusOf(requestId: string) {
  const [row] = await db
    .select({ status: optionRequests.status })
    .from(optionRequests)
    .where(eq(optionRequests.id, requestId));
  return row?.status;
}

describe("authorization", () => {
  test("an organizer cannot quote, record a payment, activate or deactivate", async () => {
    const requestId = await requestAt("accepted");
    asOrganizer();
    const quote = await sendQuoteAction({ requestId, amount: "1000", currency: "MRU" }, "fr");
    const pay = await recordPaymentAction(
      {
        requestId,
        paymentDate: "2026-11-19",
        method: "Espèces",
        invoiceNumber: "HEC-1",
        activate: "true",
      },
      "fr",
    );
    const activate = await adminOptionDecisionAction({ requestId, decision: "activate" }, "fr");
    for (const result of [quote, pay, activate])
      expect(result).toMatchObject({ ok: false, error: { code: "FORBIDDEN" } });
    expect(await statusOf(requestId)).toBe("accepted");
    expect(hasOption(await flags(), "qr_scan")).toBe(false);
  });

  test("an organizer cannot act on another organizer's event or request", async () => {
    const otherOwner = (await createUser(db)).id;
    const otherOrg = await createOrganizer(db, { ownerUserId: otherOwner });
    const otherEvent = (
      await createEvent(db, { organizerId: otherOrg.id, createdBy: otherOwner, sourceLabel: null })
    ).id;
    const theirs = await service.requestOption(db, {
      eventId: otherEvent,
      option: "custom_card",
      note: null,
      actor: { userId: otherOwner, role: "organizer" },
    });
    if (!theirs.ok) throw new Error(theirs.code);
    asOrganizer();
    expect(
      await requestOptionAction({ eventId: otherEvent, option: "qr_scan" }, "fr"),
    ).toMatchObject({ ok: false, error: { code: "FORBIDDEN" } });
    // Their request, sent with my own event id: not found, untouched.
    expect(
      await organizerOptionDecisionAction(
        { eventId, requestId: theirs.value.requestId, decision: "cancel" },
        "fr",
      ),
    ).toMatchObject({ ok: false, error: { code: "NOT_FOUND" } });
    expect(await statusOf(theirs.value.requestId)).toBe("requested");
  });

  test("an administrator cannot accept a quote for the organizer", async () => {
    const requestId = await requestAt("quoted");
    asAdmin();
    // The organizer actions require ownership of the event; an administrator has none.
    expect(
      await organizerOptionDecisionAction({ eventId, requestId, decision: "accept" }, "fr"),
    ).toMatchObject({ ok: false, error: { code: "FORBIDDEN" } });
    expect(await statusOf(requestId)).toBe("quoted");
  });
});

describe("the flow", () => {
  test("request → quote → accept → payment and activation, with history, audit and emails", async () => {
    asOrganizer();
    const requested = await requestOptionAction(
      { eventId, option: "qr_scan", note: "300 personnes, 2 jours" },
      "fr",
    );
    expect(requested).toMatchObject({ ok: true, data: { status: "requested" } });
    if (!requested.ok) return;
    const { requestId } = requested.data;
    // A second request while one is open returns the same request.
    expect(await requestOptionAction({ eventId, option: "qr_scan" }, "fr")).toMatchObject({
      ok: true,
      data: { requestId },
    });

    asAdmin();
    expect(
      await sendQuoteAction(
        { requestId, amount: "15 000", currency: "MRU", validUntil: "2099-01-01", note: "" },
        "fr",
      ),
    ).toMatchObject({ ok: true, data: { status: "quoted" } });
    const [quote] = await db.select().from(emailOutbox);
    expect(quote).toMatchObject({ template: "option-quote-sent", locale: "fr" });
    expect(quote?.payload).toMatchObject({ amount: 1_500_000, currency: "MRU", option: "qr_scan" });

    asOrganizer();
    expect(
      await organizerOptionDecisionAction({ eventId, requestId, decision: "accept" }, "fr"),
    ).toMatchObject({ ok: true, data: { status: "accepted" } });
    expect(hasOption(await flags(), "qr_scan")).toBe(false);

    asAdmin();
    expect(
      await recordPaymentAction(
        {
          requestId,
          paymentDate: "2026-11-19",
          method: "Virement",
          invoiceNumber: " HEC-2026-0012 ",
          activate: "on",
        },
        "fr",
      ),
    ).toMatchObject({ ok: true, data: { status: "active" } });
    expect(hasOption(await flags(), "qr_scan")).toBe(true);
    expect(hasOption(await flags(), "custom_card")).toBe(false);

    const [row] = await db.select().from(optionRequests).where(eq(optionRequests.id, requestId));
    expect(row).toMatchObject({
      invoiceNumber: "HEC-2026-0012",
      paymentMethod: "Virement",
      quoteAmount: 1_500_000,
      handledBy: adminId,
    });
    const notices = await db.select().from(notifications);
    expect(notices).toHaveLength(2);
    expect(notices).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          category: "org_actions",
          url: `/fr/organizer/events/${eventId}/options`,
          dedupeKey: expect.stringMatching(/^option-quote-sent:/),
        }),
        expect.objectContaining({
          category: "org_actions",
          url: `/fr/organizer/events/${eventId}/options`,
          dedupeKey: `option-activated:${requestId}`,
        }),
      ]),
    );
    const history = await db
      .select({ from: optionRequestEvents.fromStatus, to: optionRequestEvents.toStatus })
      .from(optionRequestEvents)
      .where(eq(optionRequestEvents.optionRequestId, requestId))
      .orderBy(optionRequestEvents.createdAt, optionRequestEvents.id);
    expect(history).toEqual([
      { from: null, to: "requested" },
      { from: "requested", to: "quoted" },
      { from: "quoted", to: "accepted" },
      { from: "accepted", to: "paid" },
      { from: "paid", to: "active" },
    ]);
    const audits = await db
      .select({ action: auditLog.action })
      .from(auditLog)
      .where(eq(auditLog.entityId, requestId));
    expect(audits.map((entry) => entry.action).sort()).toEqual([
      "option_request.activated",
      "option_request.paid",
      "option_request.quoted",
    ]);
    const mails = await db.select({ template: emailOutbox.template }).from(emailOutbox);
    expect(mails.map((mail) => mail.template).sort()).toEqual([
      "option-activated",
      "option-quote-sent",
    ]);
  });

  test("an expired quote cannot be accepted; a new quote can", async () => {
    const requestId = await requestAt("quoted");
    const late = new Date("2026-12-02T00:00:00Z");
    expect(
      await service.respondToQuote(db, {
        requestId,
        eventId,
        decision: "accept",
        actor: organizer(),
        now: late,
      }),
    ).toEqual({ ok: false, code: "QUOTE_EXPIRED" });
    const renewed = await service.sendQuote(db, {
      requestId,
      amount: 1_600_000,
      currency: "MRU",
      validUntil: "2026-12-31",
      note: null,
      actor: admin(),
      now: late,
    });
    expect(renewed.ok).toBe(true);
    expect(
      await service.respondToQuote(db, {
        requestId,
        eventId,
        decision: "accept",
        actor: organizer(),
        now: late,
      }),
    ).toMatchObject({ ok: true, value: { status: "accepted" } });
  });

  test("a declined or cancelled request can be followed by a new one", async () => {
    const first = await requestAt("quoted");
    asOrganizer();
    expect(
      await organizerOptionDecisionAction({ eventId, requestId: first, decision: "decline" }, "fr"),
    ).toMatchObject({ ok: true, data: { status: "declined" } });
    const second = await requestOptionAction({ eventId, option: "qr_scan" }, "fr");
    expect(second).toMatchObject({ ok: true, data: { status: "requested" } });
    if (!second.ok) return;
    expect(second.data.requestId).not.toBe(first);
    asAdmin();
    expect(
      await adminOptionDecisionAction(
        { requestId: second.data.requestId, decision: "cancel", reason: "Demande en double" },
        "fr",
      ),
    ).toMatchObject({ ok: true, data: { status: "cancelled" } });
    const [cancelled] = await db
      .select({ metadata: auditLog.metadata })
      .from(auditLog)
      .where(
        and(
          eq(auditLog.entityId, second.data.requestId),
          eq(auditLog.action, "option_request.cancelled"),
        ),
      );
    expect(cancelled?.metadata).toMatchObject({ reason: "Demande en double" });
  });

  test("a cancelled event takes no new request", async () => {
    await db.update(events).set({ status: "cancelled" }).where(eq(events.id, eventId));
    asOrganizer();
    expect(await requestOptionAction({ eventId, option: "qr_scan" }, "fr")).toMatchObject({
      ok: false,
      error: { code: "EVENT_CANCELLED" },
    });
  });
});

describe("payment and activation", () => {
  test("a payment without an invoice number is refused", async () => {
    const requestId = await requestAt("accepted");
    asAdmin();
    expect(
      await recordPaymentAction(
        { requestId, paymentDate: "2026-11-19", method: "Virement", invoiceNumber: "   " },
        "fr",
      ),
    ).toMatchObject({
      ok: false,
      error: { code: "VALIDATION_FAILED", fields: { invoiceNumber: expect.any(String) } },
    });
    // The database refuses it too, whatever the caller.
    await expect(
      db
        .update(optionRequests)
        .set({ status: "paid", paymentDate: "2026-11-19" })
        .where(eq(optionRequests.id, requestId)),
    ).rejects.toThrow();
    expect(await statusOf(requestId)).toBe("accepted");
  });

  test("activation sets the flag, writes history and audit atomically", async () => {
    const requestId = await requestAt("paid");
    state.failAudit = true;
    await expect(
      service.activateOption(db, { requestId, actor: admin(), now: NOW }),
    ).rejects.toThrow("audit store unavailable");
    expect(await statusOf(requestId)).toBe("paid");
    expect(hasOption(await flags(), "qr_scan")).toBe(false);
    const toActive = await db
      .select()
      .from(optionRequestEvents)
      .where(
        and(
          eq(optionRequestEvents.optionRequestId, requestId),
          eq(optionRequestEvents.toStatus, "active"),
        ),
      );
    expect(toActive).toHaveLength(0);

    state.failAudit = false;
    expect(await service.activateOption(db, { requestId, actor: admin(), now: NOW })).toMatchObject(
      { ok: true, value: { status: "active" } },
    );
    expect(hasOption(await flags(), "qr_scan")).toBe(true);
  });

  test("hasOption is false at every state before active and after deactivation", async () => {
    // Each state on a fresh event of the same organizer (one open request per option).
    const [{ organizerId } = { organizerId: null }] = await db
      .select({ organizerId: events.organizerId })
      .from(events)
      .where(eq(events.id, eventId));
    const freshEvent = async () => {
      eventId = (await createEvent(db, { organizerId, createdBy: ownerId, sourceLabel: null })).id;
    };
    for (const status of ["requested", "quoted", "accepted", "paid"] as const) {
      await freshEvent();
      await requestAt(status);
      expect(hasOption(await flags(), "qr_scan"), status).toBe(false);
    }
    await freshEvent();
    const requestId = await requestAt("active");
    expect(hasOption(await flags(), "qr_scan")).toBe(true);
    asAdmin();
    expect(
      await adminOptionDecisionAction(
        { requestId, decision: "deactivate", reason: "Paiement annulé par la banque" },
        "fr",
      ),
    ).toMatchObject({ ok: true, data: { status: "deactivated" } });
    expect(hasOption(await flags(), "qr_scan")).toBe(false);
    const [audit] = await db
      .select({ metadata: auditLog.metadata })
      .from(auditLog)
      .where(
        and(eq(auditLog.entityId, requestId), eq(auditLog.action, "option_request.deactivated")),
      );
    expect(audit?.metadata).toMatchObject({ reason: "Paiement annulé par la banque" });
  });

  test("two administrators activating at once produce one activation", async () => {
    const requestId = await requestAt("paid");
    const secondAdmin = {
      userId: (await createUser(db, { role: "admin" })).id,
      role: "admin" as const,
    };
    const results = await Promise.all([
      service.activateOption(db, { requestId, actor: admin(), now: NOW }),
      service.activateOption(db, { requestId, actor: secondAdmin, now: NOW }),
    ]);
    expect(results.filter((result) => result.ok)).toHaveLength(1);
    expect(results.find((result) => !result.ok)).toEqual({ ok: false, code: "INVALID_TRANSITION" });
    const activations = await db
      .select()
      .from(optionRequestEvents)
      .where(
        and(
          eq(optionRequestEvents.optionRequestId, requestId),
          eq(optionRequestEvents.toStatus, "active"),
        ),
      );
    expect(activations).toHaveLength(1);
    const audits = await db
      .select()
      .from(auditLog)
      .where(
        and(eq(auditLog.entityId, requestId), eq(auditLog.action, "option_request.activated")),
      );
    expect(audits).toHaveLength(1);
    const mails = await db
      .select()
      .from(emailOutbox)
      .where(eq(emailOutbox.template, "option-activated"));
    expect(mails).toHaveLength(1);
  });

  test("the custom card toggles only its own flag and deactivation clears assignment", async () => {
    const requested = await service.requestOption(db, {
      eventId,
      option: "custom_card",
      note: null,
      actor: organizer(),
    });
    if (!requested.ok) throw new Error(requested.code);
    const requestId = requested.value.requestId;
    await service.sendQuote(db, {
      requestId,
      amount: 500_000,
      currency: "MRU",
      validUntil: null,
      note: null,
      actor: admin(),
      now: NOW,
    });
    await service.respondToQuote(db, {
      requestId,
      eventId,
      decision: "accept",
      actor: organizer(),
      now: NOW,
    });
    await service.recordPayment(db, {
      requestId,
      paymentDate: "2026-11-19",
      method: "Espèces",
      invoiceNumber: "HEC-2026-0013",
      invoice: null,
      activate: true,
      actor: admin(),
      now: NOW,
    });
    expect(await flags()).toEqual({ qrEnabled: false, customCardEnabled: true });
    const [event] = await db
      .select({ organizerId: events.organizerId })
      .from(events)
      .where(eq(events.id, eventId))
      .limit(1);
    const [template] = await db
      .insert(cardTemplates)
      .values({
        organizerId: event?.organizerId ?? null,
        name: "Approved card",
        kind: "custom",
        status: "approved",
        approvedBy: ownerId,
        config: DEFAULT_CARD_DESIGN,
      })
      .returning({ id: cardTemplates.id });
    if (!template) throw new Error("Missing assigned template fixture");
    await db.update(events).set({ cardTemplateId: template.id }).where(eq(events.id, eventId));
    // An open card request is withdrawn with the option.
    await db.insert(cardArtworkSubmissions).values({
      eventId,
      organizerId: event?.organizerId ?? "",
      kind: "brief",
      brief: { logoPublicId: null, colors: ["18181B", "C8F169"], note: "" },
      createdBy: ownerId,
    });
    const result = await service.deactivateOption(db, {
      requestId,
      reason: "Option retirée",
      actor: admin(),
      now: NOW,
    });
    expect(result).toMatchObject({ ok: true });
    expect(await flags()).toEqual({ qrEnabled: false, customCardEnabled: false });
    const [after] = await db
      .select({ cardTemplateId: events.cardTemplateId })
      .from(events)
      .where(eq(events.id, eventId))
      .limit(1);
    expect(after?.cardTemplateId).toBeNull();
    expect(
      (await db.select({ status: cardArtworkSubmissions.status }).from(cardArtworkSubmissions))[0],
    ).toEqual({ status: "withdrawn" });
  });
});
