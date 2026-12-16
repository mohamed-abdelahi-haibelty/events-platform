import "server-only";

import { and, eq, or } from "drizzle-orm";
import { v7 } from "uuid";
import type { z } from "zod";

import type { Database, Transaction } from "@/db";
import { user } from "@/db/schema/auth";
import { cardTemplateReviews } from "@/db/schema/card-template-reviews";
import { cardTemplates } from "@/db/schema/card-templates";
import { events } from "@/db/schema/events";
import { organizers } from "@/db/schema/organizers";
import { hasOption } from "@/features/options/lib/has-option";
import { writeAudit } from "@/lib/audit";
import { enqueue } from "@/lib/email/outbox";
import { AppError } from "@/lib/errors/app-error";

import { customDesignSchema } from "./lib/template";
import { titleIn } from "./queries";
import type {
  templateAssignmentSchema,
  templateDecisionSchema,
  templateEventsSchema,
} from "./schemas";

type Target = z.infer<typeof templateAssignmentSchema>;
type Actor = { userId: string; role: "admin" | "user" };

/** Event lock order matches option activation and registration. */
export async function lockCardEvent(tx: Transaction, eventId: string, ownerId?: string) {
  const [event] = await tx
    .select({
      id: events.id,
      status: events.status,
      organizerId: events.organizerId,
      cardTemplateId: events.cardTemplateId,
      customCardEnabled: events.customCardEnabled,
    })
    .from(events)
    .where(eq(events.id, eventId))
    .limit(1)
    .for("no key update");
  if (!event?.organizerId || event.status === "cancelled") throw new AppError("NOT_FOUND");
  if (!hasOption(event, "custom_card")) throw new AppError("INVALID_TRANSITION");
  const [owner] = await tx
    .select({ id: organizers.id, userId: organizers.ownerUserId })
    .from(organizers)
    .where(and(eq(organizers.id, event.organizerId), eq(organizers.status, "approved")))
    .limit(1)
    .for("share");
  if (!owner || (ownerId && owner.userId !== ownerId)) throw new AppError("FORBIDDEN");
  return { ...event, organizerId: owner.id, ownerId: owner.userId };
}

export async function lockCustomTemplate(tx: Transaction, templateId: string, organizerId: string) {
  const [row] = await tx
    .select({ status: cardTemplates.status, config: cardTemplates.config })
    .from(cardTemplates)
    .where(
      and(
        eq(cardTemplates.id, templateId),
        eq(cardTemplates.kind, "custom"),
        eq(cardTemplates.organizerId, organizerId),
      ),
    )
    .limit(1)
    .for("update");
  if (!row) throw new AppError("NOT_FOUND");
  if (customDesignSchema.safeParse(row.config).data?.kind !== "custom")
    throw new AppError("INVALID_TRANSITION");
  return row;
}

async function auditTemplate(
  tx: Transaction,
  { eventId, templateId }: Target,
  actor: Actor,
  action: string,
) {
  await writeAudit(tx, {
    actorId: actor.userId,
    actorRole: actor.role,
    action,
    entityType: "card_template",
    entityId: templateId,
    metadata: { relatedId: eventId },
  });
}

async function notifyOwner(
  tx: Transaction,
  event: { id: string; ownerId: string },
  reviewId: string,
  template: "card-template-ready-for-review" | "card-template-approved",
) {
  const [owner] = await tx
    .select({ email: user.email, locale: user.locale })
    .from(user)
    .where(eq(user.id, event.ownerId))
    .limit(1);
  if (!owner) throw new Error("Card template review has no owner");
  const locale = owner.locale;
  const [content] = await tx
    .select({ title: titleIn(locale) })
    .from(events)
    .where(eq(events.id, event.id))
    .limit(1);
  if (!content?.title) throw new AppError("INVALID_TRANSITION");
  const key = `${template}:${reviewId}`;
  await enqueue(
    tx,
    template,
    owner.email,
    { eventId: event.id, eventTitle: content.title },
    { locale, priority: "notice", dedupeKey: key },
  );
  const { enqueueDecisionNotice } = await import("@/lib/push/decision-notices");
  await enqueueDecisionNotice(tx, {
    userId: event.ownerId,
    locale,
    key,
    eventId: event.id,
    title: content.title,
    kind: template === "card-template-ready-for-review" ? "cardReview" : "cardApproved",
  });
}

export async function sendCardTemplateForReview(db: Database, target: Target, adminId: string) {
  return db.transaction(async (tx) => {
    const event = await lockCardEvent(tx, target.eventId);
    const template = await lockCustomTemplate(tx, target.templateId, event.organizerId);
    if (template.status !== "draft") throw new AppError("INVALID_TRANSITION");

    const reviews = await tx
      .select({
        id: cardTemplateReviews.id,
        eventId: cardTemplateReviews.eventId,
        templateId: cardTemplateReviews.templateId,
        status: cardTemplateReviews.status,
      })
      .from(cardTemplateReviews)
      .where(
        or(
          eq(cardTemplateReviews.eventId, event.id),
          eq(cardTemplateReviews.templateId, target.templateId),
        ),
      )
      .orderBy(cardTemplateReviews.id)
      .limit(2);
    const current = reviews.find((row) => row.eventId === event.id);
    if (reviews.some((row) => row.eventId !== event.id) || current?.status === "pending")
      throw new AppError("INVALID_TRANSITION");

    const reviewId = v7();
    await tx
      .insert(cardTemplateReviews)
      .values({ id: reviewId, eventId: event.id, templateId: target.templateId })
      .onConflictDoUpdate({
        target: cardTemplateReviews.eventId,
        set: { id: reviewId, templateId: target.templateId, status: "pending", comment: null },
      });
    await auditTemplate(
      tx,
      target,
      { userId: adminId, role: "admin" },
      "card_template.sent_for_review",
    );
    const { markSubmissionTemplateReady } = await import("./artwork-lifecycle");
    await markSubmissionTemplateReady(tx, event.id, target.templateId);
    await notifyOwner(tx, event, reviewId, "card-template-ready-for-review");
    return { reviewId };
  });
}

async function assign(
  tx: Transaction,
  event: { id: string; cardTemplateId: string | null },
  templateId: string,
  actor: Actor,
) {
  if (event.cardTemplateId === templateId) return;
  await tx.update(events).set({ cardTemplateId: templateId }).where(eq(events.id, event.id));
  await auditTemplate(tx, { eventId: event.id, templateId }, actor, "card_template.assigned");
}

export async function decideCardTemplate(
  db: Database,
  input: z.infer<typeof templateDecisionSchema>,
  ownerId: string,
) {
  return db.transaction(async (tx) => {
    const event = await lockCardEvent(tx, input.eventId, ownerId);
    const [review] = await tx
      .select({ templateId: cardTemplateReviews.templateId, status: cardTemplateReviews.status })
      .from(cardTemplateReviews)
      .where(
        and(eq(cardTemplateReviews.eventId, event.id), eq(cardTemplateReviews.id, input.reviewId)),
      )
      .limit(1);
    if (!review || review.status !== "pending") throw new AppError("INVALID_TRANSITION");
    const template = await lockCustomTemplate(tx, review.templateId, event.organizerId);
    if (template.status !== "draft") throw new AppError("INVALID_TRANSITION");
    const target = { eventId: event.id, templateId: review.templateId };
    const actor = { userId: ownerId, role: "user" } as const;

    if (input.decision === "request_changes") {
      await tx
        .update(cardTemplateReviews)
        .set({ status: "changes_requested", comment: input.comment })
        .where(eq(cardTemplateReviews.id, input.reviewId));
      await auditTemplate(tx, target, actor, "card_template.changes_requested");
      return { emailed: false };
    }

    await tx
      .update(cardTemplateReviews)
      .set({ status: "approved" })
      .where(eq(cardTemplateReviews.id, input.reviewId));
    await tx
      .update(cardTemplates)
      .set({ status: "approved", approvedBy: ownerId })
      .where(eq(cardTemplates.id, review.templateId));
    await auditTemplate(tx, target, actor, "card_template.approved");
    await assign(tx, event, review.templateId, actor);
    await notifyOwner(tx, event, input.reviewId, "card-template-approved");
    return { emailed: true };
  });
}

async function assignApproved(tx: Transaction, target: Target, adminId: string) {
  const event = await lockCardEvent(tx, target.eventId);
  const template = await lockCustomTemplate(tx, target.templateId, event.organizerId);
  if (template.status !== "approved") throw new AppError("INVALID_TRANSITION");
  const [pending] = await tx
    .select({ id: cardTemplateReviews.id })
    .from(cardTemplateReviews)
    .where(
      and(eq(cardTemplateReviews.eventId, event.id), eq(cardTemplateReviews.status, "pending")),
    )
    .limit(1);
  if (pending) throw new AppError("INVALID_TRANSITION");
  await assign(tx, event, target.templateId, { userId: adminId, role: "admin" });
}

export async function assignApprovedCardTemplate(db: Database, target: Target, adminId: string) {
  return db.transaction((tx) => assignApproved(tx, target, adminId));
}

/**
 * The approved design on several events at once: all of them or none. Events are locked
 * in id order, so two administrators never wait on each other in a circle.
 */
export async function assignApprovedCardTemplateToEvents(
  db: Database,
  { templateId, eventIds }: z.infer<typeof templateEventsSchema>,
  adminId: string,
) {
  return db.transaction(async (tx) => {
    for (const eventId of [...new Set(eventIds)].sort())
      await assignApproved(tx, { eventId, templateId }, adminId);
  });
}

/**
 * Takes the design off an event: its cards show the standard card again. The organizer
 * is not emailed; they can ask for a card update from their options page.
 */
export async function unassignCardTemplate(db: Database, target: Target, adminId: string) {
  return db.transaction(async (tx) => {
    const [event] = await tx
      .select({ id: events.id, cardTemplateId: events.cardTemplateId })
      .from(events)
      .where(eq(events.id, target.eventId))
      .limit(1)
      .for("no key update");
    if (!event || event.cardTemplateId !== target.templateId)
      throw new AppError("INVALID_TRANSITION");
    await tx.update(events).set({ cardTemplateId: null }).where(eq(events.id, event.id));
    await auditTemplate(tx, target, { userId: adminId, role: "admin" }, "card_template.unassigned");
  });
}

/**
 * Takes back a design sent by mistake while the organizer has not answered: the draft
 * can be edited and sent again. The notice already sent stays; its link then shows that
 * nothing waits for them.
 */
export async function withdrawCardTemplateReview(
  db: Database,
  templateId: string,
  adminId: string,
) {
  const pending = and(
    eq(cardTemplateReviews.templateId, templateId),
    eq(cardTemplateReviews.status, "pending"),
  );
  return db.transaction(async (tx) => {
    // Lock order as everywhere: the event, then the review.
    const [found] = await tx
      .select({ eventId: cardTemplateReviews.eventId })
      .from(cardTemplateReviews)
      .where(pending)
      .limit(1);
    if (!found) throw new AppError("INVALID_TRANSITION");
    // Not lockCardEvent: a design sent for a cancelled event can still be taken back.
    await tx
      .select({ id: events.id })
      .from(events)
      .where(eq(events.id, found.eventId))
      .for("no key update");
    const [review] = await tx
      .select({ id: cardTemplateReviews.id, eventId: cardTemplateReviews.eventId })
      .from(cardTemplateReviews)
      .where(pending)
      .limit(1)
      .for("update");
    if (!review) throw new AppError("INVALID_TRANSITION");
    await tx.delete(cardTemplateReviews).where(eq(cardTemplateReviews.id, review.id));
    await auditTemplate(
      tx,
      { eventId: review.eventId, templateId },
      { userId: adminId, role: "admin" },
      "card_template.review_withdrawn",
    );
    return { eventId: review.eventId };
  });
}
