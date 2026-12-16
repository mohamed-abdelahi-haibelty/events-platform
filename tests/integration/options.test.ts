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
import { optionRequestCalls, optionRequestEvents, optionRequests } from "@/db/schema/options";
import { organizers } from "@/db/schema/organizers";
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
const queries = await import("@/features/options/queries");
const { countAdminQueues } = await import("@/lib/admin/queues");
const {
  requestOptionsAction,
  organizerOptionDecisionAction,
  activateOptionAction,
  adminOptionDecisionAction,
  logOptionCallAction,
  updateOptionDealAction,
} = await import("@/features/options/actions");

const db = database.db;
const NOW = new Date("2026-11-19T10:00:00Z");
let ownerId: string;
let adminId: string;
let organizerId: string;
let eventId: string;
const asOrganizer = () => Object.assign(state, { userId: ownerId, role: "user" as const });
const asAdmin = () => Object.assign(state, { userId: adminId, role: "admin" as const });
const organizer = () => ({ userId: ownerId, role: "organizer" as const });
const admin = () => ({ userId: adminId, role: "admin" as const });

beforeEach(async () => {
  await database.reset();
  Object.assign(state, { userId: "", role: "user", failAudit: false });
  ownerId = (await createUser(db, { locale: "fr", phone: "+22236000001" })).id;
  adminId = (await createUser(db, { role: "admin", locale: "fr" })).id;
  organizerId = (await createOrganizer(db, { ownerUserId: ownerId, name: "Comedy Pod" })).id;
  eventId = (
    await createEvent(db, {
      organizerId,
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

/** A pending request through the service (one tap, no phone typed). */
async function requested(option: "qr_scan" | "custom_card" = "qr_scan") {
  const result = await service.requestOptions(db, {
    eventId,
    options: [option],
    note: null,
    phone: null,
    actor: organizer(),
    now: NOW,
  });
  if (!result.ok) throw new Error(result.code);
  const requestId = result.value.options[0]?.requestId;
  if (!requestId) throw new Error("no request");
  return requestId;
}

/** A request left in a step of the former quote flow (made before quotes left the platform). */
async function legacyAt(status: "quoted" | "accepted" | "paid") {
  const [row] = await db
    .insert(optionRequests)
    .values({
      eventId,
      option: "qr_scan",
      status,
      quoteAmount: 1_500_000,
      quoteCurrency: "MRU",
      quotedAt: NOW,
      ...(status === "paid"
        ? { paymentDate: "2026-11-19", invoiceNumber: "HEC-2026-0001", paidAt: NOW }
        : {}),
      requestedBy: ownerId,
    })
    .returning({ id: optionRequests.id });
  if (!row) throw new Error("no legacy request");
  return row.id;
}

const activate = (requestId: string, actor = admin()) =>
  service.activateOption(db, { requestId, deal: null, actor, now: NOW });

async function statusOf(requestId: string) {
  const [row] = await db
    .select({ status: optionRequests.status })
    .from(optionRequests)
    .where(eq(optionRequests.id, requestId));
  return row?.status;
}

describe("authorization", () => {
  test("an organizer cannot activate, close or deactivate", async () => {
    const requestId = await requested();
    asOrganizer();
    const results = [
      await activateOptionAction({ requestId }, "fr"),
      await adminOptionDecisionAction({ requestId, decision: "cancel", reason: "Pas utile" }, "fr"),
      await adminOptionDecisionAction(
        { requestId, decision: "deactivate", reason: "Pas utile" },
        "fr",
      ),
    ];
    for (const result of results)
      expect(result).toMatchObject({ ok: false, error: { code: "FORBIDDEN" } });
    expect(await statusOf(requestId)).toBe("requested");
    expect(hasOption(await flags(), "qr_scan")).toBe(false);
  });

  test("an organizer cannot act on another organizer's event or request", async () => {
    const otherOwner = (await createUser(db)).id;
    const otherOrg = await createOrganizer(db, { ownerUserId: otherOwner });
    const otherEvent = (
      await createEvent(db, { organizerId: otherOrg.id, createdBy: otherOwner, sourceLabel: null })
    ).id;
    const theirs = await service.requestOptions(db, {
      eventId: otherEvent,
      options: ["custom_card"],
      note: null,
      phone: null,
      actor: { userId: otherOwner, role: "organizer" },
      now: NOW,
    });
    if (!theirs.ok) throw new Error(theirs.code);
    const theirId = theirs.value.options[0]?.requestId ?? "";
    asOrganizer();
    expect(
      await requestOptionsAction({ eventId: otherEvent, options: ["qr_scan"] }, "fr"),
    ).toMatchObject({ ok: false, error: { code: "FORBIDDEN" } });
    // Their request, sent with my own event id: not found, untouched.
    expect(
      await organizerOptionDecisionAction(
        { eventId, requestId: theirId, decision: "cancel" },
        "fr",
      ),
    ).toMatchObject({ ok: false, error: { code: "NOT_FOUND" } });
    expect(await statusOf(theirId)).toBe("requested");
  });

  test("an administrator cannot request for the organizer", async () => {
    asAdmin();
    expect(await requestOptionsAction({ eventId, options: ["qr_scan"] }, "fr")).toMatchObject({
      ok: false,
      error: { code: "FORBIDDEN" },
    });
    expect(await db.select().from(optionRequests)).toHaveLength(0);
  });
});

describe("the one-tap request", () => {
  test("one tap asks for both options; administrators are emailed and pushed at once", async () => {
    asOrganizer();
    const result = await requestOptionsAction(
      { eventId, options: ["qr_scan", "custom_card"] },
      "fr",
    );
    expect(result).toMatchObject({
      ok: true,
      data: {
        options: [
          { option: "qr_scan", status: "requested" },
          { option: "custom_card", status: "requested" },
        ],
      },
    });
    const rows = await db.select().from(optionRequests);
    expect(rows).toHaveLength(2);
    // No number typed and none on the organization: the account's number is called.
    for (const row of rows) expect(row.callbackPhone).toBe("+22236000001");
    const history = await db.select().from(optionRequestEvents);
    expect(history.map((entry) => [entry.fromStatus, entry.toStatus])).toEqual([
      [null, "requested"],
      [null, "requested"],
    ]);

    // One email and one push per administrator for the tap, linking the request.
    const mails = await db.select().from(emailOutbox);
    expect(mails).toHaveLength(1);
    expect(mails[0]).toMatchObject({ template: "option-requested", locale: "fr" });
    expect(mails[0]?.payload).toMatchObject({
      organizerName: "Comedy Pod",
      options: ["qr_scan", "custom_card"],
      phone: "+22236000001",
    });
    const pushes = await db.select().from(notifications);
    expect(pushes).toEqual([
      expect.objectContaining({
        userId: adminId,
        category: "admin_queue",
        url: expect.stringMatching(
          new RegExp(
            `^/fr/admin/options/${rows[0]?.id ?? "x"}|^/fr/admin/options/${rows[1]?.id ?? "x"}`,
          ),
        ),
      }),
    ]);

    // A second tap changes nothing and tells nobody again.
    expect(
      await requestOptionsAction({ eventId, options: ["qr_scan", "custom_card"] }, "fr"),
    ).toMatchObject({ ok: true });
    expect(await db.select().from(optionRequests)).toHaveLength(2);
    expect(await db.select().from(emailOutbox)).toHaveLength(1);
    expect(await db.select().from(notifications)).toHaveLength(1);
  });

  test("the number typed wins, stored in international form; the organization's number is next", async () => {
    await db
      .update(organizers)
      .set({ contactPhone: "+22222000002" })
      .where(eq(organizers.id, organizerId));
    asOrganizer();
    expect(await requestOptionsAction({ eventId, options: ["custom_card"] }, "fr")).toMatchObject({
      ok: true,
    });
    expect(
      await requestOptionsAction({ eventId, options: ["qr_scan"], phone: "46 11 22 33" }, "fr"),
    ).toMatchObject({ ok: true });
    const phones = Object.fromEntries(
      (await db.select().from(optionRequests)).map((row) => [row.option, row.callbackPhone]),
    );
    expect(phones).toEqual({ custom_card: "+22222000002", qr_scan: "+22246112233" });
    expect(
      await requestOptionsAction({ eventId, options: ["qr_scan"], phone: "12" }, "fr"),
    ).toMatchObject({
      ok: false,
      error: { code: "VALIDATION_FAILED", fields: { phone: expect.any(String) } },
    });
  });

  test("an option already working on the event is reported active, never requested again", async () => {
    await db.update(events).set({ qrEnabled: true }).where(eq(events.id, eventId));
    asOrganizer();
    expect(await requestOptionsAction({ eventId, options: ["qr_scan"] }, "fr")).toMatchObject({
      ok: true,
      data: { options: [{ option: "qr_scan", status: "active" }] },
    });
    expect(await db.select().from(optionRequests)).toHaveLength(0);
    expect(await db.select().from(emailOutbox)).toHaveLength(0);
  });

  test("a cancelled request can be followed by a new one; closing without a deal is audited", async () => {
    const first = await requested();
    asOrganizer();
    expect(
      await organizerOptionDecisionAction({ eventId, requestId: first, decision: "cancel" }, "fr"),
    ).toMatchObject({ ok: true, data: { status: "cancelled" } });
    const again = await requestOptionsAction({ eventId, options: ["qr_scan"] }, "fr");
    expect(again).toMatchObject({ ok: true, data: { options: [{ status: "requested" }] } });
    const [second] = await db
      .select({ id: optionRequests.id })
      .from(optionRequests)
      .where(eq(optionRequests.status, "requested"));
    if (!second) throw new Error("no second request");
    expect(second.id).not.toBe(first);
    asAdmin();
    expect(
      await adminOptionDecisionAction(
        { requestId: second.id, decision: "cancel", reason: "Pas de suite après l’appel" },
        "fr",
      ),
    ).toMatchObject({ ok: true, data: { status: "cancelled" } });
    const [cancelled] = await db
      .select({ metadata: auditLog.metadata })
      .from(auditLog)
      .where(
        and(eq(auditLog.entityId, second.id), eq(auditLog.action, "option_request.cancelled")),
      );
    expect(cancelled?.metadata).toMatchObject({ reason: "Pas de suite après l’appel" });
  });

  test("a cancelled event takes no new request", async () => {
    await db.update(events).set({ status: "cancelled" }).where(eq(events.id, eventId));
    asOrganizer();
    expect(await requestOptionsAction({ eventId, options: ["qr_scan"] }, "fr")).toMatchObject({
      ok: false,
      error: { code: "EVENT_CANCELLED" },
    });
  });
});

describe("activation after the agreement", () => {
  test("activation needs no recorded deal: flag, history, audit and the organizer's notices", async () => {
    const requestId = await requested();
    asAdmin();
    expect(await activateOptionAction({ requestId }, "fr")).toMatchObject({
      ok: true,
      data: { status: "active" },
    });
    expect(await flags()).toEqual({ qrEnabled: true, customCardEnabled: false });
    const history = await db
      .select({ from: optionRequestEvents.fromStatus, to: optionRequestEvents.toStatus })
      .from(optionRequestEvents)
      .where(eq(optionRequestEvents.optionRequestId, requestId))
      .orderBy(optionRequestEvents.createdAt, optionRequestEvents.id);
    expect(history).toEqual([
      { from: null, to: "requested" },
      { from: "requested", to: "active" },
    ]);
    const audits = await db
      .select({ action: auditLog.action })
      .from(auditLog)
      .where(eq(auditLog.entityId, requestId));
    expect(audits.map((entry) => entry.action)).toEqual(["option_request.activated"]);
    const mails = await db
      .select({ template: emailOutbox.template, to: emailOutbox.toAddress })
      .from(emailOutbox)
      .where(eq(emailOutbox.template, "option-activated"));
    expect(mails).toHaveLength(1);
    expect(await db.select().from(notifications).where(eq(notifications.userId, ownerId))).toEqual([
      expect.objectContaining({
        category: "org_actions",
        dedupeKey: `option-activated:${requestId}`,
      }),
    ]);
  });

  test("the deal is recorded when the administrator has it", async () => {
    const requestId = await requested();
    asAdmin();
    expect(
      await activateOptionAction(
        {
          requestId,
          amount: "15 000",
          currency: "MRU",
          paymentDate: "2026-11-19",
          method: "Bankily",
          invoiceNumber: " HEC-2026-0012 ",
        },
        "fr",
      ),
    ).toMatchObject({ ok: true, data: { status: "active" } });
    const [row] = await db.select().from(optionRequests).where(eq(optionRequests.id, requestId));
    expect(row).toMatchObject({
      quoteAmount: 1_500_000,
      quoteCurrency: "MRU",
      paymentDate: "2026-11-19",
      paymentMethod: "Bankily",
      invoiceNumber: "HEC-2026-0012",
      handledBy: adminId,
    });
    // A recorded invoice number is never blank, whatever the caller.
    await expect(
      db
        .update(optionRequests)
        .set({ invoiceNumber: "  " })
        .where(eq(optionRequests.id, requestId)),
    ).rejects.toThrow();
  });

  test("requests left in a former quote step activate too", async () => {
    for (const status of ["quoted", "accepted", "paid"] as const) {
      eventId = (await createEvent(db, { organizerId, createdBy: ownerId, sourceLabel: null })).id;
      const requestId = await legacyAt(status);
      expect(await activate(requestId), status).toMatchObject({ ok: true });
      expect(hasOption(await flags(), "qr_scan"), status).toBe(true);
    }
  });

  test("activation sets the flag, writes history and audit atomically", async () => {
    const requestId = await requested();
    state.failAudit = true;
    await expect(activate(requestId)).rejects.toThrow("audit store unavailable");
    expect(await statusOf(requestId)).toBe("requested");
    expect(hasOption(await flags(), "qr_scan")).toBe(false);
    state.failAudit = false;
    expect(await activate(requestId)).toMatchObject({ ok: true, value: { status: "active" } });
    expect(hasOption(await flags(), "qr_scan")).toBe(true);
  });

  test("hasOption is false while pending and after deactivation", async () => {
    const requestId = await requested();
    expect(hasOption(await flags(), "qr_scan")).toBe(false);
    await activate(requestId);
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
    const requestId = await requested();
    const secondAdmin = {
      userId: (await createUser(db, { role: "admin" })).id,
      role: "admin" as const,
    };
    const results = await Promise.all([activate(requestId), activate(requestId, secondAdmin)]);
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
    const mails = await db
      .select()
      .from(emailOutbox)
      .where(eq(emailOutbox.template, "option-activated"));
    expect(mails).toHaveLength(1);
  });

  test("the custom card toggles only its own flag and deactivation clears assignment", async () => {
    const requestId = await requested("custom_card");
    await activate(requestId);
    expect(await flags()).toEqual({ qrEnabled: false, customCardEnabled: true });
    const [template] = await db
      .insert(cardTemplates)
      .values({
        organizerId,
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
      organizerId,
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

describe("calls about a waiting request", () => {
  const call = (change: Record<string, unknown>) =>
    logOptionCallAction({ outcome: "no_answer", note: "", followUpOn: "", ...change }, "fr");
  const both = async () => {
    const result = await service.requestOptions(db, {
      eventId,
      options: ["qr_scan", "custom_card"],
      note: "Après 17 h",
      phone: null,
      actor: organizer(),
      now: NOW,
    });
    if (!result.ok) throw new Error(result.code);
    return result.value.options.flatMap((option) => option.requestId ?? []);
  };

  test("one call is noted on everything the event asked for, with an audit row", async () => {
    const [first, second] = await both();
    asAdmin();
    expect(await call({ requestId: first, note: "Budget à confirmer" })).toMatchObject({
      ok: true,
    });
    const calls = await db.select().from(optionRequestCalls);
    expect(calls.map((row) => row.optionRequestId).sort()).toEqual([first, second].sort());
    const rows = await db.select().from(optionRequests);
    for (const row of rows)
      expect(row).toMatchObject({ lastCallOutcome: "no_answer", followUpOn: null });
    const [audit] = await db
      .select({ metadata: auditLog.metadata })
      .from(auditLog)
      .where(eq(auditLog.action, "option_request.contacted"));
    // The outcome, never what was written.
    expect(audit?.metadata).toEqual({ relatedId: eventId, to: "no_answer" });
  });

  test("a call replaces the planned follow-up; a note alone leaves it", async () => {
    const requestId = await requested();
    asAdmin();
    const read = async () => {
      const [row] = await db.select().from(optionRequests).where(eq(optionRequests.id, requestId));
      return row;
    };
    await call({ requestId, outcome: "call_back", followUpOn: "2099-01-04" });
    expect(await read()).toMatchObject({ followUpOn: "2099-01-04", lastCallOutcome: "call_back" });
    await call({ requestId, outcome: "note", note: "Préfère WhatsApp" });
    expect(await read()).toMatchObject({ followUpOn: "2099-01-04", lastCallOutcome: "call_back" });
    await call({ requestId, outcome: "awaiting_payment" });
    expect(await read()).toMatchObject({ followUpOn: null, lastCallOutcome: "awaiting_payment" });
  });

  test("refused: an organizer, an empty note, a day already passed, a request settled", async () => {
    const requestId = await requested();
    asOrganizer();
    expect((await call({ requestId })).ok).toBe(false);
    asAdmin();
    expect((await call({ requestId, outcome: "note" })).ok).toBe(false);
    expect((await call({ requestId, followUpOn: "2020-01-01" })).ok).toBe(false);
    await activate(requestId);
    expect(await call({ requestId })).toMatchObject({
      ok: false,
      error: { code: "INVALID_TRANSITION" },
    });
    expect(await db.select().from(optionRequestCalls)).toEqual([]);
  });

  test("the organizer's page never carries the calls", async () => {
    const requestId = await requested();
    asAdmin();
    await call({ requestId, note: "Négocie beaucoup" });
    asOrganizer();
    const seen = JSON.stringify(await queries.getEventOptions(eventId, "fr"));
    expect(seen).not.toContain("Négocie beaucoup");
    expect(seen).not.toContain("no_answer");
  });
});

describe("the deal after activation", () => {
  const deal = (requestId: string, change: Record<string, unknown> = {}) =>
    updateOptionDealAction(
      {
        requestId,
        amount: "15.000 MRU",
        currency: "EUR",
        paymentDate: "2026-11-18",
        method: "bankily",
        invoiceNumber: "HEC-2026-0012",
        ...change,
      },
      "fr",
    );

  test("is completed, corrected and emptied; the currency typed with the amount wins", async () => {
    const requestId = await requested();
    await activate(requestId);
    asAdmin();
    expect((await deal(requestId)).ok).toBe(true);
    const read = async () => {
      const [row] = await db.select().from(optionRequests).where(eq(optionRequests.id, requestId));
      return row;
    };
    expect(await read()).toMatchObject({
      status: "active",
      quoteAmount: 1_500_000,
      quoteCurrency: "MRU",
      paymentDate: "2026-11-18",
      paymentMethod: "bankily",
      invoiceNumber: "HEC-2026-0012",
    });
    expect((await deal(requestId, { amount: "", paymentDate: "", method: "" })).ok).toBe(true);
    expect(await read()).toMatchObject({
      quoteAmount: null,
      quoteCurrency: null,
      paymentDate: null,
      paidAt: null,
      paymentMethod: null,
    });
    const audits = await db
      .select({ metadata: auditLog.metadata })
      .from(auditLog)
      .where(eq(auditLog.action, "option_request.deal_updated"));
    expect(audits).toHaveLength(2);
    expect(audits[0]?.metadata).toEqual({ relatedId: eventId });
  });

  test("refused: an organizer, a request not active, a payment still to come, an unreadable amount", async () => {
    const requestId = await requested();
    asAdmin();
    expect(await deal(requestId)).toMatchObject({
      ok: false,
      error: { code: "INVALID_TRANSITION" },
    });
    await activate(requestId);
    const invalid = await deal(requestId, { amount: "quinze mille", paymentDate: "" });
    expect(invalid).toMatchObject({ ok: false, error: { fields: { amount: expect.any(String) } } });
    const future = await deal(requestId, { paymentDate: "2099-01-01" });
    expect(future).toMatchObject({
      ok: false,
      error: { fields: { paymentDate: expect.any(String) } },
    });
    asOrganizer();
    expect((await deal(requestId)).ok).toBe(false);
  });
});

describe("the administrator's queue", () => {
  const list = (change: Partial<Parameters<typeof queries.listOptionQueue>[0]> = {}) =>
    queries.listOptionQueue(
      { tab: "todo", search: null, cursor: null, back: false, ...change },
      "fr",
    );
  async function pendingEvent(title: string, values: Partial<typeof optionRequests.$inferInsert>) {
    const event = await createEvent(
      db,
      { organizerId, createdBy: ownerId, status: "published", sourceLabel: null },
      { translations: [{ locale: "fr", title }] },
    );
    await db.insert(optionRequests).values({
      eventId: event.id,
      option: "qr_scan",
      requestedBy: ownerId,
      callbackPhone: "+22246445566",
      ...values,
    });
    return event.id;
  }

  test("whoever has waited longest is first, one row per event, calls planned later last", async () => {
    asAdmin();
    const planned = await pendingEvent("Planifié", {
      createdAt: new Date("2026-11-01T10:00:00Z"),
      followUpOn: "2099-01-01",
    });
    const recent = await pendingEvent("Récent", { createdAt: new Date("2026-11-18T10:00:00Z") });
    const oldest = await pendingEvent("Ancien", { createdAt: new Date("2026-11-10T10:00:00Z") });
    await db.insert(optionRequests).values({
      eventId: oldest,
      option: "custom_card",
      requestedBy: ownerId,
      createdAt: new Date("2026-11-19T10:00:00Z"),
    });
    const page = await list();
    expect(page.rows.map((row) => row.eventId)).toEqual([oldest, recent, planned]);
    expect(page.rows[0]?.options.map(({ option }) => option)).toEqual(["qr_scan", "custom_card"]);
    expect(await queries.countOptionQueue(null)).toEqual({
      todo: 3,
      active: 0,
      closed: 0,
      late: 2,
      due: 0,
    });
    const queue = (await countAdminQueues(db)).find(({ key }) => key === "options");
    expect(queue?.count).toBe(3);
  });

  test("finds an organizer who calls back, by event, name or part of the number", async () => {
    asAdmin();
    const salon = await pendingEvent("Salon des clubs", {});
    await pendingEvent("Nuit du rire", { callbackPhone: "+22236000001" });
    for (const search of ["salon", "46 44 55"])
      expect((await list({ search })).rows.map((row) => row.eventId)).toEqual([salon]);
    expect((await list({ search: "comedy" })).rows).toHaveLength(2);
    expect((await list({ search: "100%" })).rows).toEqual([]);
    expect(await queries.countOptionQueue("salon")).toMatchObject({ todo: 1 });
  });

  test("pages go forward and back without a gap", async () => {
    asAdmin();
    const ids: string[] = [];
    for (let day = 1; day <= 27; day += 1)
      ids.push(
        await pendingEvent(`Jour ${day}`, {
          createdAt: new Date(Date.UTC(2026, 9, day)),
        }),
      );
    const first = await list();
    expect(first.previous).toBeNull();
    const second = await list({ cursor: first.next });
    expect([...first.rows, ...second.rows].map((row) => row.eventId)).toEqual(ids);
    const back = await list({ cursor: second.previous, back: true });
    expect(back.rows.map((row) => row.eventId)).toEqual(ids.slice(0, 25));
  });

  test("the request page links the other option, the last deal and who to call next", async () => {
    const requestId = await requested();
    const card = await requested("custom_card");
    const waiting = await pendingEvent("Suivant", { createdAt: new Date("2026-11-10T10:00:00Z") });
    asAdmin();
    await activateOptionAction({ requestId: card, amount: "8 000" }, "fr");
    const data = await queries.getOptionRequestForAdmin(requestId, "fr");
    expect(data?.other).toMatchObject({ id: card, option: "custom_card", status: "active" });
    expect(data?.lastDeal).toMatchObject({ id: card, amount: 800_000, currency: "MRU" });
    const [next] = await db
      .select({ id: optionRequests.id })
      .from(optionRequests)
      .where(eq(optionRequests.eventId, waiting));
    expect(data?.next).toBe(next?.id);
  });
});

describe("the organizer's overview of their options", () => {
  test("lists each event under its title with where each option stands", async () => {
    const queries = await import("@/features/options/queries");
    const requestId = await requested("qr_scan");
    const other = await createEvent(db, {
      organizerId,
      createdBy: ownerId,
      status: "published",
      sourceLabel: null,
      customCardEnabled: true,
    });
    asOrganizer();

    const overview = await queries.listOptionOverview(organizerId, "fr");
    const rows = [...overview.upcoming, ...overview.past];
    expect(rows.map((row) => [row.id, row.title, row.stages])).toEqual(
      expect.arrayContaining([
        [eventId, "Événement exemple", { qr_scan: "pending", custom_card: "available" }],
        [other.id, "Événement exemple", { qr_scan: "available", custom_card: "active" }],
      ]),
    );
    expect(overview.phone).toBe("+22236000001");
    // The waiting request can be withdrawn from the list; nothing else can.
    const waiting = rows.find((row) => row.id === eventId);
    expect(waiting?.pendingRequests).toEqual({ qr_scan: requestId, custom_card: null });
    expect(rows.find((row) => row.id === other.id)?.pendingRequests).toEqual({
      qr_scan: null,
      custom_card: null,
    });
  });

  test("refuses someone outside the organizer", async () => {
    const queries = await import("@/features/options/queries");
    state.userId = (await createUser(db, { locale: "fr" })).id;
    await expect(queries.listOptionOverview(organizerId, "fr")).rejects.toThrow();
  });
});

describe("the option offered on an event's screens", () => {
  test("gives the owner each option's stage, and whether one tap is enough", async () => {
    const queries = await import("@/features/options/queries");
    const inTenDays = new Date(Date.now() + 10 * 86_400_000);
    await db
      .update(events)
      .set({ startsAt: inTenDays, endsAt: new Date(inTenDays.getTime() + 3_600_000) })
      .where(eq(events.id, eventId));
    asOrganizer();
    expect(await queries.getOptionOffer(eventId, "fr")).toMatchObject({
      title: "Événement exemple",
      daysLeft: 10,
      open: true,
      stages: { qr_scan: "available", custom_card: "available" },
      hadQrBefore: false,
      phoneKnown: true,
    });

    await requested("qr_scan");
    await createEvent(db, {
      organizerId,
      createdBy: ownerId,
      status: "published",
      sourceLabel: null,
      qrEnabled: true,
    });
    expect(await queries.getOptionOffer(eventId, "fr")).toMatchObject({
      stages: { qr_scan: "pending", custom_card: "available" },
      hadQrBefore: true,
    });
  });

  test("is closed for an event that is over, and absent for anyone but the owner", async () => {
    const queries = await import("@/features/options/queries");
    asOrganizer();
    expect((await queries.getOptionOffer(eventId, "fr"))?.open).toBe(false);
    asAdmin();
    expect(await queries.getOptionOffer(eventId, "fr")).toBeNull();
    state.userId = (await createUser(db, { locale: "fr" })).id;
    state.role = "user";
    expect(await queries.getOptionOffer(eventId, "fr")).toBeNull();
  });

  test("the events list offers it for the soonest event nobody asked it for", async () => {
    const queries = await import("@/features/options/queries");
    const before = new Date("2026-11-01T10:00:00Z");
    const later = await createEvent(db, {
      organizerId,
      createdBy: ownerId,
      status: "published",
      sourceLabel: null,
      startsAt: new Date("2026-12-20T10:00Z"),
      endsAt: new Date("2026-12-20T18:00Z"),
    });
    expect(await queries.soonestEventWithoutQr(organizerId, before)).toBe(eventId);
    // The day before at noon is too late for a call within 24 hours: the next one is offered.
    const tooLate = new Date("2026-11-19T12:00:00Z");
    expect(await queries.soonestEventWithoutQr(organizerId, tooLate)).toBe(later.id);
    await requested("qr_scan");
    expect(await queries.soonestEventWithoutQr(organizerId, before)).toBe(later.id);
    await db.update(events).set({ qrEnabled: true }).where(eq(events.id, later.id));
    expect(await queries.soonestEventWithoutQr(organizerId, before)).toBeNull();
  });
});

describe("the daily reminders of the QR option", () => {
  // The event starts on 2026-11-20 at 10:00 UTC.
  const daysBefore = (days: number) =>
    new Date(new Date("2026-11-20T08:00:00Z").getTime() - days * 86_400_000);
  const keys = async () =>
    (await db.select({ key: emailOutbox.dedupeKey }).from(emailOutbox))
      .map((row) => row.key)
      .sort();
  const run = async (days: number) =>
    (await import("@/features/options/reminders")).enqueueOptionReminders(db, {
      now: daysBefore(days),
    });

  test("remind the owner once ahead and once just before, by email and push", async () => {
    expect(await run(12)).toMatchObject({ emailed: 0 });
    expect(await run(9)).toEqual({ events: 1, emailed: 1, pushed: 1 });
    expect(await run(8)).toMatchObject({ emailed: 0, pushed: 0 });
    expect(await run(2)).toMatchObject({ emailed: 1, pushed: 1 });
    expect(await run(1)).toMatchObject({ emailed: 0 });
    expect(await keys()).toEqual([
      `option-reminder:${eventId}:early`,
      `option-reminder:${eventId}:late`,
    ]);
    const [push] = await db.select().from(notifications);
    expect(push).toMatchObject({
      userId: ownerId,
      category: "org_actions",
      url: `/fr/organizer/events/${eventId}/options?from=reminder`,
    });
  });

  test("send one reminder a day even when two are due", async () => {
    await db.update(events).set({ registeredCount: 80 }).where(eq(events.id, eventId));
    expect(await run(20)).toMatchObject({ emailed: 1 });
    expect(await keys()).toEqual([`option-reminder:${eventId}:crowd`]);
    expect(await run(3)).toMatchObject({ emailed: 1 });
    expect(await run(2)).toMatchObject({ emailed: 0 });
  });

  test("leave alone whoever asked, has the option, or cannot use it", async () => {
    const requestId = await requested("qr_scan");
    expect(await run(9)).toMatchObject({ events: 0 });
    // Closed after the call: the answer stands.
    await service.cancelRequest(db, {
      requestId,
      reason: "Pas cette fois",
      actor: admin(),
      now: NOW,
    });
    expect(await run(9)).toMatchObject({ events: 0 });

    await db.delete(optionRequestEvents);
    await db.delete(optionRequests);
    for (const change of [{ qrEnabled: true }, { status: "cancelled" as const }]) {
      await db.update(events).set(change).where(eq(events.id, eventId));
      expect(await run(9)).toMatchObject({ events: 0 });
      await db
        .update(events)
        .set({ qrEnabled: false, status: "published" })
        .where(eq(events.id, eventId));
    }
    await db.update(organizers).set({ status: "suspended" }).where(eq(organizers.id, organizerId));
    expect(await run(9)).toMatchObject({ events: 0 });
  });
});
