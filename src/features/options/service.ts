import "server-only";

import { and, eq, inArray, isNull, or, sql } from "drizzle-orm";

import type { Database, Transaction } from "@/db";
import { user } from "@/db/schema/auth";
import { events, eventTranslations } from "@/db/schema/events";
import { optionRequestCalls, optionRequestEvents, optionRequests } from "@/db/schema/options";
import { organizers } from "@/db/schema/organizers";
import { writeAudit } from "@/lib/audit";
import { PUSH, type Locale } from "@/lib/config";
import { AppError } from "@/lib/errors/app-error";
import { fail, ok, type Result } from "@/lib/errors/result";

import type { CallOutcome } from "./lib/calls";
import { hasOption } from "./lib/has-option";
import {
  OPEN_OPTION_STATUSES,
  PENDING_OPTION_STATUSES,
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

/** One option's outcome after a one-tap request. */
export type RequestedOption = {
  option: PaidOption;
  /** Null when the option was already active on the event (nothing to ask). */
  requestId: string | null;
  status: OptionStatus;
  created: boolean;
};

/**
 * Tells every administrator at once, by email and push, that an organizer is waiting
 * for a call: revenue depends on calling back quickly, so this does not wait for the
 * daily summary (owner decision, 2026-12-14).
 */
async function notifyAdmins(
  tx: Transaction,
  input: {
    eventId: string;
    requestId: string;
    options: readonly PaidOption[];
    organizerName: string;
    phone: string | null;
    now: Date;
  },
) {
  const { enqueue } = await import("@/lib/email/outbox");
  const { enqueueNotifications } = await import("@/lib/push/enqueue");
  const { createTranslator } = await import("next-intl");
  const { loadMessages } = await import("@/lib/i18n/messages");
  const admins = await tx
    .select({ id: user.id, email: user.email, locale: user.locale })
    .from(user)
    .where(and(eq(user.role, "admin"), or(isNull(user.banned), eq(user.banned, false))))
    .limit(20);
  for (const admin of admins) {
    const locale = (admin.locale ?? "fr") as Locale;
    const [content] = await tx
      .select({ title: eventTranslations.title })
      .from(eventTranslations)
      .where(eq(eventTranslations.eventId, input.eventId))
      .orderBy(
        sql`case when ${eventTranslations.locale} = ${locale} then 0 else 1 end, ${eventTranslations.locale}`,
      )
      .limit(1);
    if (!content) continue;
    const key = `option-requested:${input.requestId}:${admin.id}`;
    await enqueue(
      tx,
      "option-requested",
      admin.email,
      {
        requestId: input.requestId,
        eventTitle: content.title,
        organizerName: input.organizerName,
        options: [...input.options],
        phone: input.phone,
      },
      { locale, priority: "notice", dedupeKey: key },
    );
    const t = createTranslator({
      locale,
      messages: await loadMessages(locale),
      namespace: "push.optionRequested",
    });
    await enqueueNotifications(tx, [
      {
        userId: admin.id,
        category: "admin_queue",
        title: t("title", { organizer: input.organizerName }),
        body: t("body", { title: content.title }),
        url: `/${locale}/admin/options/${input.requestId}`,
        tag: `option-request-${input.requestId}`,
        dedupeKey: key,
        expiresAt: new Date(input.now.getTime() + PUSH.ttlSeconds * 1000),
      },
    ]);
  }
  return admins.length > 0;
}

/**
 * An organizer's one-tap request for one or both options on their event: no form, no
 * quote. The agency calls back on `phone` (else the organizer's contact or account
 * number), agrees the price and is paid offline. Idempotent: an option already active
 * or already requested is returned as it is. Cancelled or archived events take none.
 */
export async function requestOptions(
  db: Database,
  input: {
    eventId: string;
    options: readonly PaidOption[];
    note: string | null;
    phone: string | null;
    actor: OptionActorRef;
    now: Date;
  },
): Promise<Result<{ options: RequestedOption[]; emailed: boolean }>> {
  return run(db, async (tx) => {
    const [event] = await tx
      .select({
        status: events.status,
        qrEnabled: events.qrEnabled,
        customCardEnabled: events.customCardEnabled,
        organizerStatus: organizers.status,
        organizerName: organizers.name,
        contactPhone: organizers.contactPhone,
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
    const [owner] = await tx
      .select({ phone: user.phone })
      .from(user)
      .where(eq(user.id, input.actor.userId))
      .limit(1);
    const phone = input.phone ?? event.contactPhone ?? owner?.phone ?? null;
    const results: RequestedOption[] = [];
    for (const option of new Set(input.options)) {
      if (hasOption(event, option)) {
        results.push({ option, requestId: null, status: "active", created: false });
        continue;
      }
      const to = stepTo(null, "request", input.actor);
      const [created] = await tx
        .insert(optionRequests)
        .values({
          eventId: input.eventId,
          option,
          status: to,
          requestNote: input.note,
          callbackPhone: phone,
          requestedBy: input.actor.userId,
        })
        .onConflictDoNothing()
        .returning({ id: optionRequests.id });
      if (!created) {
        const [open] = await tx
          .select({ id: optionRequests.id, status: optionRequests.status })
          .from(optionRequests)
          .where(
            and(
              eq(optionRequests.eventId, input.eventId),
              eq(optionRequests.option, option),
              inArray(optionRequests.status, [...OPEN_OPTION_STATUSES]),
            ),
          )
          .limit(1);
        if (!open) throw new AppError("CONFLICT");
        results.push({ option, requestId: open.id, status: open.status, created: false });
        continue;
      }
      await recordHistory(tx, {
        requestId: created.id,
        from: null,
        to,
        actor: input.actor,
        note: input.note,
      });
      results.push({ option, requestId: created.id, status: to, created: true });
    }
    const fresh = results.filter((result) => result.created);
    const first = fresh[0]?.requestId;
    const emailed = first
      ? await notifyAdmins(tx, {
          eventId: input.eventId,
          requestId: first,
          options: fresh.map((result) => result.option),
          organizerName: event.organizerName,
          phone,
          now: input.now,
        })
      : false;
    return { options: results, emailed };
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

/** The deal agreed offline, recorded with the activation when there is one. */
export type OptionDeal = {
  amount: number | null;
  currency: string | null;
  paymentDate: string | null;
  method: string | null;
  invoiceNumber: string | null;
  invoice: { publicId: string; format: string } | null;
};

async function activateLocked(
  tx: Transaction,
  request: { id: string; eventId: string; option: PaidOption; status: OptionStatus },
  deal: OptionDeal | null,
  actor: OptionActorRef,
  now: Date,
) {
  const { enqueue } = await import("@/lib/email/outbox");
  const to = stepTo(request.status, "activate", actor);
  const amount = deal?.amount && deal.currency ? deal.amount : null;
  await tx
    .update(optionRequests)
    .set({
      status: to,
      activatedAt: now,
      handledBy: actor.userId,
      ...(amount !== null ? { quoteAmount: amount, quoteCurrency: deal?.currency } : {}),
      ...(deal?.paymentDate ? { paymentDate: deal.paymentDate, paidAt: now } : {}),
      ...(deal?.method ? { paymentMethod: deal.method } : {}),
      ...(deal?.invoiceNumber?.trim() ? { invoiceNumber: deal.invoiceNumber.trim() } : {}),
      ...(deal?.invoice
        ? { invoicePublicId: deal.invoice.publicId, invoiceFormat: deal.invoice.format }
        : {}),
    })
    .where(eq(optionRequests.id, request.id));
  await setOptionFlag(tx, request.eventId, request.option, true);
  await recordHistory(tx, { requestId: request.id, from: request.status, to, actor });
  await writeAudit(tx, {
    actorId: actor.userId,
    actorRole: auditRole(actor),
    action: "option_request.activated",
    entityType: "option_request",
    entityId: request.id,
    metadata: { relatedId: request.eventId, from: request.status, to },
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
 * Activation once the deal is agreed offline: the flag, the history, the audit row and
 * the organizer's email together. The deal (amount, payment, invoice) is recorded when
 * the administrator has it; none of it is required.
 */
export async function activateOption(
  db: Database,
  input: { requestId: string; deal: OptionDeal | null; actor: OptionActorRef; now: Date },
): Promise<Result<Step & { event: ChangedEvent; option: PaidOption }>> {
  return run(db, async (tx) => {
    const { event, request } = await lockRequest(tx, input.requestId);
    const emailed = await activateLocked(tx, request, input.deal, input.actor, input.now);
    return {
      requestId: request.id,
      status: "active" as const,
      emailed,
      event,
      option: request.option,
    };
  });
}

/**
 * Completes or corrects the deal of an active option: the form comes filled, so an empty
 * field clears what was there. The invoice file stays unless a new one replaces it.
 */
export async function updateOptionDeal(
  db: Database,
  input: { requestId: string; deal: OptionDeal; actor: OptionActorRef; now: Date },
): Promise<Result<Step>> {
  return run(db, async (tx) => {
    const { request } = await lockRequest(tx, input.requestId);
    if (input.actor.role !== "admin") throw new AppError("FORBIDDEN");
    if (request.status !== "active") throw new AppError("INVALID_TRANSITION");
    const { deal } = input;
    const amount = deal.currency ? deal.amount : null;
    await tx
      .update(optionRequests)
      .set({
        quoteAmount: amount,
        quoteCurrency: amount === null ? null : deal.currency,
        paymentDate: deal.paymentDate,
        paidAt: deal.paymentDate ? sql`coalesce(${optionRequests.paidAt}, ${input.now})` : null,
        paymentMethod: deal.method,
        invoiceNumber: deal.invoiceNumber?.trim() || null,
        handledBy: input.actor.userId,
        ...(deal.invoice
          ? { invoicePublicId: deal.invoice.publicId, invoiceFormat: deal.invoice.format }
          : {}),
      })
      .where(eq(optionRequests.id, request.id));
    await writeAudit(tx, {
      actorId: input.actor.userId,
      actorRole: auditRole(input.actor),
      action: "option_request.deal_updated",
      entityType: "option_request",
      entityId: request.id,
      metadata: { relatedId: request.eventId },
    });
    return { requestId: request.id, status: request.status, emailed: false };
  });
}

/**
 * Notes a call about a waiting request. One call settles everything the organizer asked
 * for the event, so every pending request of the event gets the entry. A call replaces
 * the planned follow-up; a plain note only moves it when it gives a new date. The audit
 * row says who and what outcome, never the note.
 */
export async function logOptionCall(
  db: Database,
  input: {
    requestId: string;
    outcome: CallOutcome;
    note: string | null;
    followUpOn: string | null;
    actor: OptionActorRef;
    now: Date;
  },
): Promise<Result<Step>> {
  return run(db, async (tx) => {
    const { request } = await lockRequest(tx, input.requestId);
    if (input.actor.role !== "admin") throw new AppError("FORBIDDEN");
    const pending = await tx
      .select({ id: optionRequests.id })
      .from(optionRequests)
      .where(
        and(
          eq(optionRequests.eventId, request.eventId),
          inArray(optionRequests.status, [...PENDING_OPTION_STATUSES]),
        ),
      )
      .for("update");
    const ids = pending.map(({ id }) => id);
    if (!ids.includes(request.id)) throw new AppError("INVALID_TRANSITION");
    await tx.insert(optionRequestCalls).values(
      ids.map((optionRequestId) => ({
        optionRequestId,
        authorId: input.actor.userId,
        outcome: input.outcome,
        note: input.note,
        followUpOn: input.followUpOn,
        createdAt: input.now,
      })),
    );
    const isCall = input.outcome !== "note";
    if (isCall || input.followUpOn)
      await tx
        .update(optionRequests)
        .set({
          followUpOn: input.followUpOn,
          ...(isCall ? { lastCallAt: input.now, lastCallOutcome: input.outcome } : {}),
        })
        .where(inArray(optionRequests.id, ids));
    await writeAudit(tx, {
      actorId: input.actor.userId,
      actorRole: auditRole(input.actor),
      action: "option_request.contacted",
      entityType: "option_request",
      entityId: request.id,
      metadata: { relatedId: request.eventId, to: input.outcome },
    });
    return { requestId: request.id, status: request.status, emailed: false };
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
