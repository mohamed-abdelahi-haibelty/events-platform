"use server";

import type { Database } from "@/db";
import { z } from "zod";
import { requireAdmin, requireEventAccess } from "@/lib/authz";
import { CARD_DESIGN } from "@/lib/config";
import { kickOutbox } from "@/lib/email/kick";
import { serverEnv } from "@/lib/env";
import { fail, ok } from "@/lib/errors/result";
import { consumeRateLimit, rateLimitKey } from "@/lib/rate-limit";
import { createSafeAction } from "@/lib/safe-action";

import {
  templateAssignmentSchema,
  templateDecisionSchema,
  templateEventsSchema,
  templateIdSchema,
} from "./schemas";

const services = () => Promise.all([import("@/db"), import("./review-service")]);

async function requireOwner({ eventId }: { eventId: string }) {
  const access = await requireEventAccess(eventId, "manage");
  if (!access.ok) return access;
  return access.value.organizerId ? access : fail("FORBIDDEN");
}

function actorId(userId: string | null) {
  if (!userId) throw new Error("Guarded action without a user");
  return userId;
}

async function canNotify(db: Database, userId: string) {
  const secret = serverEnv.BETTER_AUTH_SECRET;
  if (!secret) throw new Error("BETTER_AUTH_SECRET is not set");
  const { allowed } = await consumeRateLimit(
    db,
    rateLimitKey("card-template-review", userId, secret),
    CARD_DESIGN.reviewsPerHour,
    3600,
  );
  return allowed;
}

export const sendCardTemplateForReviewAction = createSafeAction({
  name: "cards.send-template",
  schema: templateAssignmentSchema,
  guard: requireAdmin,
  async handler(input, { userId }) {
    const [{ db }, { sendCardTemplateForReview }] = await services();
    const adminId = actorId(userId);
    if (!(await canNotify(db, adminId))) return fail("RATE_LIMITED");
    const result = await sendCardTemplateForReview(db, input, adminId);
    kickOutbox();
    return ok(result);
  },
});

export const decideCardTemplateAction = createSafeAction({
  name: "cards.decide-template",
  schema: templateDecisionSchema,
  guard: requireOwner,
  async handler(input, { userId }) {
    const [{ db }, { decideCardTemplate }] = await services();
    const ownerId = actorId(userId);
    if (input.decision === "approve" && !(await canNotify(db, ownerId)))
      return fail("RATE_LIMITED");
    const result = await decideCardTemplate(db, input, ownerId);
    if (result.emailed) kickOutbox();
    return ok(null);
  },
});

export const assignCardTemplateAction = createSafeAction({
  name: "cards.assign-template",
  schema: templateAssignmentSchema,
  guard: requireAdmin,
  async handler(input, { userId }) {
    const [{ db }, { assignApprovedCardTemplate }] = await services();
    await assignApprovedCardTemplate(db, input, actorId(userId));
    return ok(null);
  },
});

export const assignCardTemplateToEventsAction = createSafeAction({
  name: "cards.assign-template-events",
  schema: templateEventsSchema,
  guard: requireAdmin,
  async handler(input, { userId }) {
    const [{ db }, { assignApprovedCardTemplateToEvents }] = await services();
    await assignApprovedCardTemplateToEvents(db, input, actorId(userId));
    return ok(null);
  },
});

export const unassignCardTemplateAction = createSafeAction({
  name: "cards.unassign-template",
  schema: templateAssignmentSchema,
  guard: requireAdmin,
  async handler(input, { userId }) {
    const [{ db }, { unassignCardTemplate }] = await services();
    await unassignCardTemplate(db, input, actorId(userId));
    return ok(null);
  },
});

export const withdrawCardTemplateReviewAction = createSafeAction({
  name: "cards.withdraw-review",
  schema: templateIdSchema,
  guard: requireAdmin,
  async handler({ templateId }, { userId }) {
    const [{ db }, { withdrawCardTemplateReview }] = await services();
    return ok(await withdrawCardTemplateReview(db, templateId, actorId(userId)));
  },
});

export const resendCardsAction = createSafeAction({
  name: "cards.resend",
  schema: z.strictObject({ eventId: z.uuid() }),
  guard: requireOwner,
  async handler({ eventId }, { userId }) {
    const [{ db }, { requestCardResend }] = await Promise.all([
      import("@/db"),
      import("./resend-service"),
    ]);
    const ownerId = actorId(userId);
    if (!(await canNotify(db, ownerId))) return fail("RATE_LIMITED");
    const result = await requestCardResend(db, eventId, ownerId);
    if (result.queued > 0) kickOutbox();
    return ok(null);
  },
});
