"use server";

import { headers } from "next/headers";

import { trackServer } from "@/lib/analytics/server";
import { requireAdmin, requireEventAccess } from "@/lib/authz";
import { invalidatePublicEvent } from "@/lib/cache/invalidate";
import { verifyUpload } from "@/lib/cloudinary/server";
import { fail, ok } from "@/lib/errors/result";
import { createSafeAction } from "@/lib/safe-action";

import { phoneSchema } from "@/features/profile/lib/phone";

import {
  activateOptionSchema,
  adminOptionDecisionSchema,
  organizerOptionDecisionSchema,
  requestOptionsSchema,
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

/** The server schema: the browser one plus the full phone parser. */
const requestOptionsServerSchema = requestOptionsSchema.extend({
  phone: requestOptionsSchema.shape.phone.pipe(phoneSchema.nullable()),
});

/**
 * The organizer's one-tap request, for one option or both (idempotent). Administrators
 * are told at once by email and push; the agency calls back.
 */
export const requestOptionsAction = createSafeAction({
  name: "options.request",
  schema: requestOptionsServerSchema,
  guard: requireOptionOwner,
  async handler(input, { userId }) {
    const [{ db }, { requestOptions }] = await loadService();
    const result = await requestOptions(db, {
      ...input,
      actor: organizer(userId),
      now: new Date(),
    });
    if (!result.ok) return result;
    await afterStep(result.value);
    const consent = await dnt();
    for (const created of result.value.options.filter((option) => option.created))
      trackServer(consent, "option_requested", { option: created.option });
    return ok({
      options: result.value.options.map(({ option, status }) => ({ option, status })),
    });
  },
});

/** The organizer withdraws a request the agency has not activated yet. */
export const organizerOptionDecisionAction = createSafeAction({
  name: "options.organizer-decision",
  schema: organizerOptionDecisionSchema,
  guard: requireOptionOwner,
  async handler(input, { userId }) {
    const [{ db }, service] = await loadService();
    const result = await service.cancelRequest(db, {
      requestId: input.requestId,
      eventId: input.eventId,
      reason: null,
      actor: organizer(userId),
      now: new Date(),
    });
    return result.ok ? ok({ status: result.value.status }) : result;
  },
});

/** An administrator activates once the deal is agreed, recording it when there is one. */
export const activateOptionAction = createSafeAction({
  name: "options.activate",
  schema: activateOptionSchema,
  guard: requireAdmin,
  async handler(input, { userId }) {
    if (!userId) return fail("UNAUTHENTICATED");
    let invoice: { publicId: string; format: string } | null = null;
    if (input.invoicePublicId) {
      const verified = await verifyUpload("private_document", input.invoicePublicId, userId);
      if (!verified.ok) return verified;
      invoice = verified.value;
    }
    const [{ db }, { activateOption }] = await loadService();
    const result = await activateOption(db, {
      requestId: input.requestId,
      deal: {
        amount: input.amount,
        currency: input.amount === null ? null : input.currency,
        paymentDate: input.paymentDate,
        method: input.method,
        invoiceNumber: input.invoiceNumber,
        invoice,
      },
      actor: admin(userId),
      now: new Date(),
    });
    if (!result.ok) return result;
    await afterStep(result.value);
    trackServer(await dnt(), "option_activated", { option: result.value.option });
    return ok({ status: result.value.status });
  },
});

/** Closing a request without a deal, or deactivation: both with a reason. */
export const adminOptionDecisionAction = createSafeAction({
  name: "options.admin-decision",
  schema: adminOptionDecisionSchema,
  guard: requireAdmin,
  async handler(input, { userId }) {
    const [{ db }, service] = await loadService();
    const actor = admin(userId);
    const now = new Date();
    if (input.decision === "cancel") {
      const result = await service.cancelRequest(db, {
        requestId: input.requestId,
        reason: input.reason,
        actor,
        now,
      });
      return result.ok ? ok({ status: result.value.status }) : result;
    }
    const result = await service.deactivateOption(db, {
      requestId: input.requestId,
      reason: input.reason,
      actor,
      now,
    });
    if (!result.ok) return result;
    await afterStep(result.value);
    return ok({ status: result.value.status });
  },
});
