import "server-only";

import { and, eq, inArray, sql } from "drizzle-orm";

import type { Database, Transaction } from "@/db";
import { user } from "@/db/schema/auth";
import { events, eventTranslations } from "@/db/schema/events";
import { optionRequestEvents, optionRequests } from "@/db/schema/options";
import { organizers } from "@/db/schema/organizers";
import { writeAudit } from "@/lib/audit";
import type { Locale } from "@/lib/config";
import { AppError } from "@/lib/errors/app-error";
import { fail, ok, type Result } from "@/lib/errors/result";

import { isQuoteValid } from "./lib/quote";
import {
  OPEN_OPTION_STATUSES,
  nextStatus,
  type OptionAction,
  type OptionActor,
  type OptionStatus,
  type PaidOption,
} from "./lib/status";

export type OptionActorRef = { userId: string; role: OptionActor };

/** The event whose public pages and cards change when a flag changes. */
export type ChangedEvent = { id: string; slug: string };

type Step = { requestId: string; status: OptionStatus; emailed: boolean };

/** Runs one transaction; an expected refusal thrown inside rolls it back and is returned. */
async function run<T>(db: Database, work: (tx: Transaction) => Promise<T>): Promise<Result<T>> {
  try {
    return ok(await db.transaction(work));
  } catch (error) {
    if (error instanceof AppError) return fail(error.code);
    throw error;
  }
}

const auditRole = (actor: OptionActorRef) => (actor.role === "admin" ? "admin" : "user");

/**
 * Locks a request for a step. The event row is locked first (the order used for every
 * event-scoped write), so activation and deactivation serialise with each other and
 * with registrations; a second administrator then sees the new status and is refused.
 * `eventId`, when given, must match: an organizer acts only on their own event.
 */
async function lockRequest(tx: Transaction, requestId: string, eventId?: string) {
  const [target] = await tx
    .select({ eventId: optionRequests.eventId })
    .from(optionRequests)
    .where(eq(optionRequests.id, requestId))
    .limit(1);
  if (!target || (eventId !== undefined && target.eventId !== eventId))
    throw new AppError("NOT_FOUND");
  const [event] = await tx
    .select({ id: events.id, slug: events.slug, status: events.status })
    .from(events)
    .where(eq(events.id, target.eventId))
    .limit(1)
    .for("no key update", { of: events });
  const [request] = await tx
    .select({
      id: optionRequests.id,
      eventId: optionRequests.eventId,
      option: optionRequests.option,
      status: optionRequests.status,
      quoteAmount: optionRequests.quoteAmount,
      quoteCurrency: optionRequests.quoteCurrency,
      quoteValidUntil: optionRequests.quoteValidUntil,
      quoteNote: optionRequests.quoteNote,
    })
    .from(optionRequests)
    .where(eq(optionRequests.id, requestId))
    .limit(1)
    .for("update");
  if (!event || !request) throw new AppError("NOT_FOUND");
  return { event, request };
}

function stepTo(status: OptionStatus | null, action: OptionAction, actor: OptionActorRef) {
  const to = nextStatus(status, action, actor.role);
  if (!to) throw new AppError("INVALID_TRANSITION");
  return to;
}

async function recordHistory(
  tx: Transaction,
  entry: {
    requestId: string;
    from: OptionStatus | null;
    to: OptionStatus;
    actor: OptionActorRef;
    note?: string | null;
  },
) {
  await tx.insert(optionRequestEvents).values({
    optionRequestId: entry.requestId,
    fromStatus: entry.from,
    toStatus: entry.to,
    actorId: entry.actor.userId,
    actorRole: entry.actor.role,
    note: entry.note ?? null,
  });
}

/** The organizer's owner account, with the event title in their language. */
async function ownerOf(tx: Transaction, eventId: string) {
  const [owner] = await tx
    .select({
      userId: user.id,
      email: user.email,
      locale: user.locale,
      contentLocale: events.contentLocale,
    })
    .from(events)
    .innerJoin(organizers, eq(organizers.id, events.organizerId))
    .innerJoin(user, eq(user.id, organizers.ownerUserId))
    .where(eq(events.id, eventId))
    .limit(1);
  if (!owner) return null;
  const locale = (owner.locale ?? owner.contentLocale) as Locale;
  const [title] = await tx
    .select({ title: eventTranslations.title })
    .from(eventTranslations)
    .where(eq(eventTranslations.eventId, eventId))
    .orderBy(
      sql`case when ${eventTranslations.locale} = ${locale} then 0 when ${eventTranslations.locale} = ${owner.contentLocale} then 1 else 2 end`,
    )
    .limit(1);
  if (!title) return null;
  return { userId: owner.userId, email: owner.email, locale, eventTitle: title.title };
}

/**
 * An organizer asks for an option on their event. Idempotent: an open request for the
 * same option is returned as it is. Cancelled or archived events take no new request.
 */
export async function requestOption(
  db: Database,
  input: { eventId: string; option: PaidOption; note: string | null; actor: OptionActorRef },
): Promise<Result<{ requestId: string; status: OptionStatus; created: boolean }>> {
  return run(db, async (tx) => {
    const [event] = await tx
      .select({
        status: events.status,
        organizerStatus: organizers.status,
        ownerUserId: organizers.ownerUserId,
      })
      .from(events)
      .innerJoin(organizers, eq(organizers.id, events.organizerId))
      .where(eq(events.id, input.eventId))
      .limit(1)
      .for("share", { of: [events, organizers] });
    if (!event) throw new AppError("NOT_FOUND");
    if (event.organizerStatus !== "approved" || event.ownerUserId !== input.actor.userId)
      throw new AppError("FORBIDDEN");
    if (event.status === "cancelled") throw new AppError("EVENT_CANCELLED");
    if (event.status === "archived") throw new AppError("INVALID_TRANSITION");
    const to = stepTo(null, "request", input.actor);
    const [created] = await tx
      .insert(optionRequests)
      .values({
        eventId: input.eventId,
        option: input.option,
        status: to,
        requestNote: input.note,
        requestedBy: input.actor.userId,
      })
      .onConflictDoNothing()
      .returning({ id: optionRequests.id, status: optionRequests.status });
    if (!created) {
      const [open] = await tx
        .select({ id: optionRequests.id, status: optionRequests.status })
        .from(optionRequests)
        .where(
          and(
            eq(optionRequests.eventId, input.eventId),
            eq(optionRequests.option, input.option),
            inArray(optionRequests.status, [...OPEN_OPTION_STATUSES]),
          ),
        )
        .limit(1);
      if (!open) throw new AppError("CONFLICT");
      return { requestId: open.id, status: open.status, created: false };
    }
    await recordHistory(tx, {
      requestId: created.id,
      from: null,
      to,
      actor: input.actor,
      note: input.note,
    });
    return { requestId: created.id, status: to, created: true };
  });
}

/**
 * An administrator sends (or replaces) the quote. Audited; the organizer's owner gets
 * the quote by email.
 */
export async function sendQuote(
  db: Database,
  input: {
    requestId: string;
    amount: number;
    currency: string;
    validUntil: string | null;
    note: string | null;
    actor: OptionActorRef;
    now: Date;
  },
): Promise<Result<Step>> {
  const { enqueue } = await import("@/lib/email/outbox");
  return run(db, async (tx) => {
    const { request } = await lockRequest(tx, input.requestId);
    const to = stepTo(request.status, "quote", input.actor);
    await tx
      .update(optionRequests)
      .set({
        status: to,
        quoteAmount: input.amount,
        quoteCurrency: input.currency,
        quoteValidUntil: input.validUntil,
        quoteNote: input.note,
        quotedAt: input.now,
        handledBy: input.actor.userId,
      })
      .where(eq(optionRequests.id, request.id));
    await recordHistory(tx, {
      requestId: request.id,
      from: request.status,
      to,
      actor: input.actor,
    });
    await writeAudit(tx, {
      actorId: input.actor.userId,
      actorRole: auditRole(input.actor),
      action: "option_request.quoted",
      entityType: "option_request",
      entityId: request.id,
      metadata: { relatedId: request.eventId, from: request.status, to },
    });
    const owner = await ownerOf(tx, request.eventId);
    if (owner) {
      const key = `option-quote-sent:${request.id}:${input.now.getTime()}`;
      await enqueue(
        tx,
        "option-quote-sent",
        owner.email,
        {
          eventId: request.eventId,
          eventTitle: owner.eventTitle,
          option: request.option,
          amount: input.amount,
          currency: input.currency,
          validUntil: input.validUntil,
          note: input.note,
        },
        {
          locale: owner.locale,
          priority: "notice",
          dedupeKey: key,
        },
      );
      const { enqueueDecisionNotice } = await import("@/lib/push/decision-notices");
      await enqueueDecisionNotice(tx, {
        userId: owner.userId,
        locale: owner.locale,
        kind: "optionQuote",
        key,
        eventId: request.eventId,
        title: owner.eventTitle,
        now: input.now,
      });
    }
    return { requestId: request.id, status: to, emailed: owner !== null };
  });
}

/** The organizer accepts (while the quote is valid) or declines the quote. */
export async function respondToQuote(
  db: Database,
  input: {
    requestId: string;
    eventId: string;
    decision: "accept" | "decline";
    actor: OptionActorRef;
    now: Date;
  },
): Promise<Result<Step & { option: PaidOption }>> {
  return run(db, async (tx) => {
    const { request } = await lockRequest(tx, input.requestId, input.eventId);
    const to = stepTo(request.status, input.decision, input.actor);
    if (input.decision === "accept" && !isQuoteValid(request.quoteValidUntil, input.now))
      throw new AppError("QUOTE_EXPIRED");
    await tx
      .update(optionRequests)
      .set({ status: to, ...(to === "declined" ? { closedAt: input.now } : {}) })
      .where(eq(optionRequests.id, request.id));
    await recordHistory(tx, {
      requestId: request.id,
      from: request.status,
      to,
      actor: input.actor,
    });
    return { requestId: request.id, status: to, emailed: false, option: request.option };
  });
}

/**
 * Either side cancels before activation. An administrator gives a reason (audited);
 * the organizer may. `eventId` scopes an organizer's cancellation to their own event.
 */
export async function cancelRequest(
  db: Database,
  input: {
    requestId: string;
    eventId?: string;
    reason: string | null;
    actor: OptionActorRef;
    now: Date;
  },
): Promise<Result<Step>> {
  return run(db, async (tx) => {
    const { request } = await lockRequest(tx, input.requestId, input.eventId);
    const to = stepTo(request.status, "cancel", input.actor);
    await tx
      .update(optionRequests)
      .set({
        status: to,
        closedAt: input.now,
        closingReason: input.reason,
        ...(input.actor.role === "admin" ? { handledBy: input.actor.userId } : {}),
      })
      .where(eq(optionRequests.id, request.id));
    await recordHistory(tx, {
      requestId: request.id,
      from: request.status,
      to,
      actor: input.actor,
      note: input.reason,
    });
    await writeAudit(tx, {
      actorId: input.actor.userId,
      actorRole: auditRole(input.actor),
      action: "option_request.cancelled",
      entityType: "option_request",
      entityId: request.id,
      metadata: {
        relatedId: request.eventId,
        from: request.status,
        to,
        ...(input.reason ? { reason: input.reason } : {}),
      },
    });
    return { requestId: request.id, status: to, emailed: false };
  });
}

/** Sets or clears the event flag an option controls (custom card: unlocks templates). */
async function setOptionFlag(tx: Transaction, eventId: string, option: PaidOption, on: boolean) {
  if (option === "custom_card" && !on) {
    const { withdrawOpenSubmissions } = await import("@/features/cards/artwork-lifecycle");
    await withdrawOpenSubmissions(tx, eventId);
  }
  await tx
    .update(events)
    .set(
      option === "qr_scan"
        ? { qrEnabled: on }
        : { customCardEnabled: on, ...(!on ? { cardTemplateId: null } : {}) },
    )
    .where(eq(events.id, eventId));
}

async function activateLocked(
  tx: Transaction,
  request: { id: string; eventId: string; option: PaidOption },
  actor: OptionActorRef,
  now: Date,
) {
  const { enqueue } = await import("@/lib/email/outbox");
  const to = stepTo("paid", "activate", actor);
  await tx
    .update(optionRequests)
    .set({ status: to, activatedAt: now, handledBy: actor.userId })
    .where(eq(optionRequests.id, request.id));
  await setOptionFlag(tx, request.eventId, request.option, true);
  await recordHistory(tx, { requestId: request.id, from: "paid", to, actor });
  await writeAudit(tx, {
    actorId: actor.userId,
    actorRole: auditRole(actor),
    action: "option_request.activated",
    entityType: "option_request",
    entityId: request.id,
    metadata: { relatedId: request.eventId, from: "paid", to },
  });
  const owner = await ownerOf(tx, request.eventId);
  if (owner) {
    const key = `option-activated:${request.id}`;
    await enqueue(
      tx,
      "option-activated",
      owner.email,
      { eventId: request.eventId, eventTitle: owner.eventTitle, option: request.option },
      { locale: owner.locale, priority: "notice", dedupeKey: key },
    );
    const { enqueueDecisionNotice } = await import("@/lib/push/decision-notices");
    await enqueueDecisionNotice(tx, {
      userId: owner.userId,
      locale: owner.locale,
      kind: "optionActivated",
      key,
      eventId: request.eventId,
      title: owner.eventTitle,
      now,
    });
  }
  return owner !== null;
}

/**
 * The administrator records the offline payment: date, method and the agency's invoice
 * number (required), with the invoice file if there is one. `activate` also activates
 * the option in the same transaction.
 */
export async function recordPayment(
  db: Database,
  input: {
    requestId: string;
    paymentDate: string;
    method: string;
    invoiceNumber: string;
    invoice: { publicId: string; format: string } | null;
    activate: boolean;
    actor: OptionActorRef;
    now: Date;
  },
): Promise<Result<Step & { event: ChangedEvent | null; option: PaidOption }>> {
  return run(db, async (tx) => {
    const { event, request } = await lockRequest(tx, input.requestId);
    const to = stepTo(request.status, "record_payment", input.actor);
    const invoiceNumber = input.invoiceNumber.trim();
    if (!invoiceNumber) throw new AppError("VALIDATION_FAILED");
    await tx
      .update(optionRequests)
      .set({
        status: to,
        paymentDate: input.paymentDate,
        paymentMethod: input.method,
        invoiceNumber,
        invoicePublicId: input.invoice?.publicId ?? null,
        invoiceFormat: input.invoice?.format ?? null,
        paidAt: input.now,
        handledBy: input.actor.userId,
      })
      .where(eq(optionRequests.id, request.id));
    await recordHistory(tx, {
      requestId: request.id,
      from: request.status,
      to,
      actor: input.actor,
    });
    await writeAudit(tx, {
      actorId: input.actor.userId,
      actorRole: auditRole(input.actor),
      action: "option_request.paid",
      entityType: "option_request",
      entityId: request.id,
      metadata: { relatedId: request.eventId, from: request.status, to },
    });
    if (!input.activate)
      return {
        requestId: request.id,
        status: to,
        emailed: false,
        event: null,
        option: request.option,
      };
    const emailed = await activateLocked(tx, request, input.actor, input.now);
    return {
      requestId: request.id,
      status: "active" as const,
      emailed,
      event,
      option: request.option,
    };
  });
}

/** Activation after payment: the flag, the history, the audit row and the email together. */
export async function activateOption(
  db: Database,
  input: { requestId: string; actor: OptionActorRef; now: Date },
): Promise<Result<Step & { event: ChangedEvent; option: PaidOption }>> {
  return run(db, async (tx) => {
    const { event, request } = await lockRequest(tx, input.requestId);
    stepTo(request.status, "activate", input.actor);
    const emailed = await activateLocked(tx, request, input.actor, input.now);
    return {
      requestId: request.id,
      status: "active" as const,
      emailed,
      event,
      option: request.option,
    };
  });
}

/** An administrator withdraws an active option, with a reason: the flag goes back off. */
export async function deactivateOption(
  db: Database,
  input: { requestId: string; reason: string; actor: OptionActorRef; now: Date },
): Promise<Result<Step & { event: ChangedEvent }>> {
  return run(db, async (tx) => {
    const { event, request } = await lockRequest(tx, input.requestId);
    const to = stepTo(request.status, "deactivate", input.actor);
    await tx
      .update(optionRequests)
      .set({
        status: to,
        closedAt: input.now,
        closingReason: input.reason,
        handledBy: input.actor.userId,
      })
      .where(eq(optionRequests.id, request.id));
    await setOptionFlag(tx, request.eventId, request.option, false);
    await recordHistory(tx, {
      requestId: request.id,
      from: request.status,
      to,
      actor: input.actor,
      note: input.reason,
    });
    await writeAudit(tx, {
      actorId: input.actor.userId,
      actorRole: auditRole(input.actor),
      action: "option_request.deactivated",
      entityType: "option_request",
      entityId: request.id,
      metadata: { relatedId: request.eventId, from: request.status, to, reason: input.reason },
    });
    return { requestId: request.id, status: to, emailed: false, event };
  });
}
