import "server-only";

import { and, eq, exists, ne } from "drizzle-orm";
import type { Database, Transaction } from "@/db";
import { cardArtworkSubmissions } from "@/db/schema/card-artwork-submissions";
import { cardTemplateReviews } from "@/db/schema/card-template-reviews";
import { cardTemplates } from "@/db/schema/card-templates";
import { events } from "@/db/schema/events";
import { organizers } from "@/db/schema/organizers";
import { writeAudit } from "@/lib/audit";
import { AppError } from "@/lib/errors/app-error";
import type { z } from "zod";
import { customDesignSchema, STANDARD_CARD_TEMPLATE } from "./lib/template";
import { lockCardEvent } from "./review-service";
import type { saveCardTemplateSchema } from "./schemas";

/**
 * The organizer's open brief that a new draft answers: still waiting, for the same
 * organizer. It moves to "in preparation" with the draft, so a second administrator
 * sees the work has started. Lock order as everywhere: the event, then the submission.
 */
async function claimBrief(tx: Transaction, submissionId: string, organizerId: string) {
  const [submission] = await tx
    .select({ eventId: cardArtworkSubmissions.eventId })
    .from(cardArtworkSubmissions)
    .where(eq(cardArtworkSubmissions.id, submissionId))
    .limit(1);
  if (!submission) throw new AppError("NOT_FOUND");
  const event = await lockCardEvent(tx, submission.eventId);
  const [locked] = await tx
    .select({
      status: cardArtworkSubmissions.status,
      kind: cardArtworkSubmissions.kind,
      organizerId: cardArtworkSubmissions.organizerId,
    })
    .from(cardArtworkSubmissions)
    .where(eq(cardArtworkSubmissions.id, submissionId))
    .limit(1)
    .for("update");
  if (
    locked?.status !== "submitted" ||
    locked.kind !== "brief" ||
    locked.organizerId !== organizerId ||
    event.organizerId !== organizerId
  )
    throw new AppError("INVALID_TRANSITION");
}

export async function saveCardTemplate(
  db: Database,
  input: z.infer<typeof saveCardTemplateSchema>,
  actorId: string,
) {
  return db.transaction(async (tx) => {
    const { config, id, name, organizerId, submissionId } = input;
    if (submissionId && (id || !organizerId)) throw new AppError("VALIDATION_FAILED");
    if ((config.kind === "standard") !== (organizerId === null))
      throw new AppError("VALIDATION_FAILED");

    let templateId: string;
    if (id) {
      const [current] = await tx
        .select({
          id: cardTemplates.id,
          kind: cardTemplates.kind,
          organizerId: cardTemplates.organizerId,
          status: cardTemplates.status,
        })
        .from(cardTemplates)
        .where(eq(cardTemplates.id, id))
        .limit(1)
        .for("update");
      if (!current || current.kind !== config.kind || current.organizerId !== organizerId)
        throw new AppError("NOT_FOUND");
      if (current.kind === "custom" && current.status !== "draft")
        throw new AppError("INVALID_TRANSITION");
      const [pending] = await tx
        .select({ id: cardTemplateReviews.id })
        .from(cardTemplateReviews)
        .where(
          and(eq(cardTemplateReviews.templateId, id), eq(cardTemplateReviews.status, "pending")),
        )
        .limit(1);
      if (pending) throw new AppError("INVALID_TRANSITION");
      await tx.update(cardTemplates).set({ name, config }).where(eq(cardTemplates.id, id));
      templateId = id;
    } else {
      if (!organizerId) throw new AppError("INVALID_TRANSITION");
      const [owner] = await tx
        .select({ id: organizers.id })
        .from(organizers)
        .where(
          and(
            eq(organizers.id, organizerId),
            eq(organizers.status, "approved"),
            exists(
              tx
                .select({ id: events.id })
                .from(events)
                .where(
                  and(
                    eq(events.organizerId, organizers.id),
                    eq(events.customCardEnabled, true),
                    ne(events.status, "cancelled"),
                  ),
                ),
            ),
          ),
        )
        .limit(1);
      if (!owner) throw new AppError("NOT_FOUND");
      if (submissionId) await claimBrief(tx, submissionId, organizerId);
      const [created] = await tx
        .insert(cardTemplates)
        .values({ kind: "custom", organizerId, name, config })
        .returning({ id: cardTemplates.id });
      if (!created) throw new Error("Template insert returned no row");
      templateId = created.id;
      if (submissionId)
        await tx
          .update(cardArtworkSubmissions)
          .set({ status: "in_progress", templateId })
          .where(eq(cardArtworkSubmissions.id, submissionId));
    }

    await writeAudit(tx, {
      actorId,
      actorRole: "admin",
      action: id ? "card_template.edited" : "card_template.created",
      entityType: "card_template",
      entityId: templateId,
      ...(submissionId ? { metadata: { relatedId: submissionId } } : {}),
    });
    return { id: templateId };
  });
}

/** A new private draft with the same design, for the same organizer. */
export async function duplicateCardTemplate(
  db: Database,
  sourceId: string,
  name: string,
  actorId: string,
) {
  return db.transaction(async (tx) => {
    const [source] = await tx
      .select({ organizerId: cardTemplates.organizerId, config: cardTemplates.config })
      .from(cardTemplates)
      .where(and(eq(cardTemplates.id, sourceId), eq(cardTemplates.kind, "custom")))
      .limit(1);
    const config = customDesignSchema.safeParse(source?.config);
    if (!source?.organizerId || !config.success) throw new AppError("NOT_FOUND");
    const [created] = await tx
      .insert(cardTemplates)
      .values({
        kind: "custom",
        organizerId: source.organizerId,
        name: name.slice(0, 100),
        config: config.data,
      })
      .returning({ id: cardTemplates.id });
    if (!created) throw new Error("Template insert returned no row");
    await writeAudit(tx, {
      actorId,
      actorRole: "admin",
      action: "card_template.duplicated",
      entityType: "card_template",
      entityId: created.id,
      metadata: { relatedId: sourceId },
    });
    return { id: created.id };
  });
}

/**
 * Puts back the original standard card (lime ticket, both logos) on every card without
 * a design of its own, at once.
 */
export async function restoreStandardCard(db: Database, actorId: string) {
  return db.transaction(async (tx) => {
    const [standard] = await tx
      .update(cardTemplates)
      .set({ config: STANDARD_CARD_TEMPLATE.config })
      .where(eq(cardTemplates.kind, "standard"))
      .returning({ id: cardTemplates.id });
    if (!standard) throw new AppError("NOT_FOUND");
    await writeAudit(tx, {
      actorId,
      actorRole: "admin",
      action: "card_template.restored",
      entityType: "card_template",
      entityId: standard.id,
    });
  });
}
