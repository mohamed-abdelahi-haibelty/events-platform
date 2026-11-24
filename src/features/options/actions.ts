"use server";

import { headers } from "next/headers";

import { trackServer } from "@/lib/analytics/server";
import { requireAdmin, requireEventAccess } from "@/lib/authz";
import { invalidatePublicEvent } from "@/lib/cache/invalidate";
import { verifyUpload } from "@/lib/cloudinary/server";
import { fail, ok } from "@/lib/errors/result";
import { createSafeAction } from "@/lib/safe-action";

import {
  adminOptionDecisionSchema,
  organizerOptionDecisionSchema,
  recordPaymentSchema,
  requestOptionSchema,
  sendQuoteSchema,
} from "./schemas";
import type { ChangedEvent, OptionActorRef } from "./service";

const loadService = () => Promise.all([import("@/db"), import("./service")]);

/**
 * Options are the organizer's: `manage` access to an event that belongs to an
 * organizer. Administrators act through their own actions below, never through these.
 */
async function requireOptionOwner({ eventId }: { eventId: string }) {
  const access = await requireEventAccess(eventId, "manage");
  if (!access.ok) return access;
  if (access.value.organizerId === null) return fail("FORBIDDEN");
  return ok({ userId: access.value.userId });
}

const organizer = (userId: string | null): OptionActorRef => {
  if (!userId) throw new Error("Guarded action without a user");
  return { userId, role: "organizer" };
};
const admin = (userId: string | null): OptionActorRef => {
  if (!userId) throw new Error("Guarded action without a user");
  return { userId, role: "admin" };
};

/** After a committed step: send queued email now, refresh the event where a flag changed. */
async function afterStep(step: { emailed: boolean; event?: ChangedEvent | null }) {
  if (step.emailed) {
    const { kickOutbox } = await import("@/lib/email/kick");
    kickOutbox();
  }
  if (step.event) invalidatePublicEvent(step.event);
}

const dnt = async () => (await headers()).get("dnt");

/** The organizer asks for an option (idempotent while a request is open). */
export const requestOptionAction = createSafeAction({
  name: "options.request",
  schema: requestOptionSchema,
  guard: requireOptionOwner,
  async handler(input, { userId }) {
    const [{ db }, { requestOption }] = await loadService();
    const result = await requestOption(db, { ...input, actor: organizer(userId) });
    if (!result.ok) return result;
    if (result.value.created)
      trackServer(await dnt(), "option_requested", { option: input.option });
    return ok({ requestId: result.value.requestId, status: result.value.status });
  },
});

/** The organizer accepts or declines the quote, or withdraws the request before activation. */
export const organizerOptionDecisionAction = createSafeAction({
  name: "options.organizer-decision",
  schema: organizerOptionDecisionSchema,
  guard: requireOptionOwner,
  async handler(input, { userId }) {
    const [{ db }, service] = await loadService();
    const actor = organizer(userId);
    const now = new Date();
    if (input.decision === "cancel") {
      const result = await service.cancelRequest(db, {
        requestId: input.requestId,
        eventId: input.eventId,
        reason: null,
        actor,
        now,
      });
      return result.ok ? ok({ status: result.value.status }) : result;
    }
    const result = await service.respondToQuote(db, {
      requestId: input.requestId,
      eventId: input.eventId,
      decision: input.decision,
      actor,
      now,
    });
    if (!result.ok) return result;
    if (result.value.status === "accepted")
      trackServer(await dnt(), "option_quote_accepted", { option: result.value.option });
    return ok({ status: result.value.status });
  },
});

/** An administrator sends (or replaces) a quote; the organizer is emailed. */
export const sendQuoteAction = createSafeAction({
  name: "options.quote",
  schema: sendQuoteSchema,
  guard: requireAdmin,
  async handler(input, { userId }) {
    const [{ db }, { sendQuote }] = await loadService();
    const result = await sendQuote(db, { ...input, actor: admin(userId), now: new Date() });
    if (!result.ok) return result;
    await afterStep(result.value);
    return ok({ status: result.value.status });
  },
});

/** An administrator records the offline payment, and may activate in the same step. */
export const recordPaymentAction = createSafeAction({
  name: "options.payment",
  schema: recordPaymentSchema,
  guard: requireAdmin,
  async handler(input, { userId }) {
    if (!userId) return fail("UNAUTHENTICATED");
    let invoice: { publicId: string; format: string } | null = null;
    if (input.invoicePublicId) {
      const verified = await verifyUpload("private_document", input.invoicePublicId, userId);
      if (!verified.ok) return verified;
      invoice = verified.value;
    }
    const [{ db }, { recordPayment }] = await loadService();
    const result = await recordPayment(db, {
      requestId: input.requestId,
      paymentDate: input.paymentDate,
      method: input.method,
      invoiceNumber: input.invoiceNumber,
      invoice,
      activate: input.activate,
      actor: admin(userId),
      now: new Date(),
    });
    if (!result.ok) return result;
    await afterStep(result.value);
    if (result.value.status === "active")
      trackServer(await dnt(), "option_activated", { option: result.value.option });
    return ok({ status: result.value.status });
  },
});

/** Activation after payment, cancellation with a reason, or deactivation with a reason. */
export const adminOptionDecisionAction = createSafeAction({
  name: "options.admin-decision",
  schema: adminOptionDecisionSchema,
  guard: requireAdmin,
  async handler(input, { userId }) {
    const [{ db }, service] = await loadService();
    const actor = admin(userId);
    const now = new Date();
    switch (input.decision) {
      case "activate": {
        const result = await service.activateOption(db, {
          requestId: input.requestId,
          actor,
          now,
        });
        if (!result.ok) return result;
        await afterStep(result.value);
        trackServer(await dnt(), "option_activated", { option: result.value.option });
        return ok({ status: result.value.status });
      }
      case "cancel": {
        const result = await service.cancelRequest(db, {
          requestId: input.requestId,
          reason: input.reason,
          actor,
          now,
        });
        return result.ok ? ok({ status: result.value.status }) : result;
      }
      case "deactivate": {
        const result = await service.deactivateOption(db, {
          requestId: input.requestId,
          reason: input.reason,
          actor,
          now,
        });
        if (!result.ok) return result;
        await afterStep(result.value);
        return ok({ status: result.value.status });
      }
      default: {
        const unknown: never = input;
        throw new Error(`Unknown decision ${JSON.stringify(unknown)}`);
      }
    }
  },
});
