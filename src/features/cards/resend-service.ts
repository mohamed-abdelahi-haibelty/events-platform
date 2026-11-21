import "server-only";

import { and, asc, eq, gt, isNull, lte, or, sql } from "drizzle-orm";

import type { Database, Transaction } from "@/db";
import { user } from "@/db/schema/auth";
import { cardTemplateResends } from "@/db/schema/card-template-resends";
import { emailOutbox } from "@/db/schema/email";
import { events } from "@/db/schema/events";
import { registrations } from "@/db/schema/registrations";
import { writeAudit } from "@/lib/audit";
import { CARD_RESEND, EMAIL_PRIORITY } from "@/lib/config";
import { EMAIL_TEMPLATES } from "@/lib/email/templates";
import { publicEnv } from "@/lib/env";
import { AppError } from "@/lib/errors/app-error";

import { cardPath, titleIn } from "./queries";
import { lockCardEvent, lockCustomTemplate } from "./review-service";

type Campaign = Pick<typeof cardTemplateResends.$inferSelect, "eventId" | "cursor">;
const template = "registration-card-updated";

/** Enqueue a bounded slice, moving the durable cursor in the same transaction. */
async function queueBatch(tx: Transaction, campaign: Campaign, limit: number) {
  const rows = await tx
    .select({
      id: registrations.id,
      token: registrations.cardToken,
      title: titleIn(sql<string>`${user.locale}`),
      email: user.email,
      locale: user.locale,
    })
    .from(registrations)
    .innerJoin(events, eq(events.id, registrations.eventId))
    .innerJoin(cardTemplateResends, eq(cardTemplateResends.eventId, registrations.eventId))
    .innerJoin(user, eq(user.id, registrations.userId))
    .where(
      and(
        eq(registrations.eventId, campaign.eventId),
        lte(registrations.createdAt, cardTemplateResends.requestedAt),
        or(
          isNull(registrations.cancelledAt),
          gt(registrations.cancelledAt, cardTemplateResends.requestedAt),
        ),
        campaign.cursor ? gt(registrations.id, campaign.cursor) : undefined,
      ),
    )
    .orderBy(asc(registrations.id))
    .limit(limit);
  const queued = rows.length
    ? await tx
        .insert(emailOutbox)
        .values(
          rows.map((row) => ({
            toAddress: row.email,
            template,
            payload: EMAIL_TEMPLATES[template].payloadSchema.parse({
              eventTitle: row.title,
              cardUrl: new URL(cardPath(row.locale, row.token), publicEnv.NEXT_PUBLIC_APP_URL).href,
            }),
            locale: row.locale,
            priority: EMAIL_PRIORITY.bulk,
            dedupeKey: `${template}:${row.id}`,
          })),
        )
        .onConflictDoNothing({ target: emailOutbox.dedupeKey })
        .returning({ id: emailOutbox.id })
    : [];
  await tx
    .update(cardTemplateResends)
    .set({
      cursor: rows.at(-1)?.id ?? campaign.cursor,
      completedAt: rows.length < limit ? sql`clock_timestamp()` : null,
    })
    .where(eq(cardTemplateResends.eventId, campaign.eventId));
  return queued.length;
}

/** The organizer's single request, serialized with assignment and deactivation. */
export async function requestCardResend(db: Database, eventId: string, userId: string) {
  return db.transaction(async (tx) => {
    const event = await lockCardEvent(tx, eventId, userId);
    if (!event.cardTemplateId) throw new AppError("INVALID_TRANSITION");
    const design = await lockCustomTemplate(tx, event.cardTemplateId, event.organizerId);
    if (design.status !== "approved") throw new AppError("INVALID_TRANSITION");
    const [campaign] = await tx
      .insert(cardTemplateResends)
      .values({ eventId })
      .onConflictDoNothing()
      .returning({
        eventId: cardTemplateResends.eventId,
        cursor: cardTemplateResends.cursor,
      });
    if (!campaign) return { queued: 0 };
    const count = await queueBatch(tx, campaign, CARD_RESEND.batchSize);
    await writeAudit(tx, {
      actorId: userId,
      actorRole: "user",
      action: "card_template.resend_requested",
      entityType: "card_template",
      entityId: event.cardTemplateId,
      metadata: { relatedId: eventId },
    });
    return { queued: count };
  });
}

/** The existing daily job continues the oldest pending campaigns, up to the batch budget. */
export async function queuePendingCardResends(db: Database) {
  return db.transaction(async (tx) => {
    const campaigns = await tx
      .select({ eventId: cardTemplateResends.eventId, cursor: cardTemplateResends.cursor })
      .from(cardTemplateResends)
      .where(isNull(cardTemplateResends.completedAt))
      .orderBy(asc(cardTemplateResends.requestedAt), asc(cardTemplateResends.eventId))
      .limit(CARD_RESEND.cronCampaignLimit)
      .for("update", { skipLocked: true });
    let queued = 0;
    for (const campaign of campaigns)
      queued += await queueBatch(tx, campaign, CARD_RESEND.batchSize);
    return { queued };
  });
}
