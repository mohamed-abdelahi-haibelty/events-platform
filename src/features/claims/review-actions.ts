"use server";

import { and, eq, ne } from "drizzle-orm";
import { updateTag } from "next/cache";

import type { Transaction } from "@/db";
import { user } from "@/db/schema/auth";
import { eventClaims } from "@/db/schema/claims";
import { events, eventTranslations } from "@/db/schema/events";
import { organizers } from "@/db/schema/organizers";
import { storedCtaSettings } from "@/features/events/lib/cta-settings";
import { writeAudit } from "@/lib/audit";
import { requireAdmin } from "@/lib/authz";
import { invalidatePublicEvent } from "@/lib/cache/invalidate";
import { organizerTag } from "@/lib/cache/tags";
import type { Locale } from "@/lib/config";
import { AppError } from "@/lib/errors/app-error";
import { fail, ok } from "@/lib/errors/result";
import { createSafeAction } from "@/lib/safe-action";

import { approvalRefusal } from "./lib/rules";
import { claimDecisionSchema } from "./schemas";

type Recipient = { claimId: string; email: string; locale: Locale };

/** The event's title in the recipient's language, else its content language. */
async function titleFor(tx: Transaction, eventId: string, contentLocale: string, locale: Locale) {
  const titles = await tx
    .select({ locale: eventTranslations.locale, title: eventTranslations.title })
    .from(eventTranslations)
    .where(eq(eventTranslations.eventId, eventId))
    .limit(3);
  const title = (
    titles.find((entry) => entry.locale === locale) ??
    titles.find((entry) => entry.locale === contentLocale) ??
    titles[0]
  )?.title;
  if (!title) throw new Error("Event without translation");
  return title;
}

/** The account that receives a claim's decision: the organizer's owner. */
function owners(tx: Transaction) {
  return tx
    .select({
      claimId: eventClaims.id,
      organizerId: eventClaims.organizerId,
      userId: user.id,
      email: user.email,
      locale: user.locale,
    })
    .from(eventClaims)
    .innerJoin(organizers, eq(organizers.id, eventClaims.organizerId))
    .innerJoin(user, eq(user.id, organizers.ownerUserId));
}

/**
 * An administrator approves or refuses a claim. Approval, in one transaction: the event
 * gets the claiming organizer (its source line stays as history), its main button
 * becomes "register" only if the administrator chose so, other pending claims on the
 * event are refused, and audit rows record the former state. Emails go through the
 * outbox in the same transaction; public pages are refreshed afterwards.
 */
export const decideClaimAction = createSafeAction({
  name: "claims.decide",
  schema: claimDecisionSchema,
  guard: requireAdmin,
  async handler(input, { userId, locale }) {
    if (!userId) return fail("UNAUTHENTICATED");
    // Lazy: the outbox opens the database pool on import (builds have no database).
    const [{ db }, { enqueue }, { kickOutbox }] = await Promise.all([
      import("@/db"),
      import("@/lib/email/outbox"),
      import("@/lib/email/kick"),
    ]);
    const { enqueueDecisionNotice } = await import("@/lib/push/decision-notices");
    const decided = await db.transaction(async (tx) => {
      const [claim] = await tx
        .select({
          id: eventClaims.id,
          eventId: eventClaims.eventId,
          organizerId: eventClaims.organizerId,
          status: eventClaims.status,
        })
        .from(eventClaims)
        .where(eq(eventClaims.id, input.claimId))
        .limit(1)
        .for("update");
      if (!claim) throw new AppError("NOT_FOUND");
      if (claim.status !== "pending") throw new AppError("INVALID_TRANSITION");
      const [event] = await tx
        .select({
          id: events.id,
          slug: events.slug,
          status: events.status,
          organizerId: events.organizerId,
          ctaMode: events.ctaMode,
          contentLocale: events.contentLocale,
        })
        .from(events)
        .where(eq(events.id, claim.eventId))
        .limit(1)
        .for("update");
      if (!event) throw new AppError("NOT_FOUND");
      const decidedAt = new Date();
      const [recipient] = await owners(tx).where(eq(eventClaims.id, claim.id)).limit(1);
      const toRecipient = (row: { claimId: string; email: string; locale: string | null }) =>
        ({
          claimId: row.claimId,
          email: row.email,
          locale: (row.locale ?? locale) as Locale,
        }) satisfies Recipient;

      if (input.decision === "reject") {
        await tx
          .update(eventClaims)
          .set({
            status: "rejected",
            decidedBy: userId,
            decidedAt,
            decisionReason: input.reason,
          })
          .where(eq(eventClaims.id, claim.id));
        await writeAudit(tx, {
          actorId: userId,
          actorRole: "admin",
          action: "claim.rejected",
          entityType: "event_claim",
          entityId: claim.id,
          metadata: { relatedId: event.id, reason: input.reason },
        });
        if (recipient) {
          const to = toRecipient(recipient);
          const title = await titleFor(tx, event.id, event.contentLocale, to.locale);
          const key = `claim-rejected:${claim.id}`;
          await enqueue(
            tx,
            "claim-rejected",
            to.email,
            {
              eventTitle: title,
              reason: input.reason,
            },
            { locale: to.locale, priority: "notice", dedupeKey: key },
          );
          await enqueueDecisionNotice(tx, {
            userId: recipient.userId,
            locale: to.locale,
            kind: "claimRejected",
            key,
            title,
            eventId: event.id,
            eventSlug: event.slug,
          });
        }
        return { event, organizerId: null, emailed: !!recipient };
      }

      const [organizer] = await tx
        .select({ status: organizers.status })
        .from(organizers)
        .where(eq(organizers.id, claim.organizerId))
        .limit(1)
        .for("share");
      const refusal = approvalRefusal({
        claimStatus: claim.status,
        eventOrganizerId: event.organizerId,
        organizerStatus: organizer?.status ?? "rejected",
      });
      if (refusal) throw new AppError(refusal);

      // The transfer. The source line is kept: it records where the event came from.
      const button =
        input.switchToRegister && event.ctaMode !== "register"
          ? storedCtaSettings({
              ctaMode: "register",
              ctaUrl: null,
              contactEmail: null,
              contactPhone: null,
            })
          : {};
      await tx
        .update(events)
        .set({ organizerId: claim.organizerId, ...button })
        .where(eq(events.id, event.id));
      await tx
        .update(eventClaims)
        .set({ status: "approved", decidedBy: userId, decidedAt })
        .where(eq(eventClaims.id, claim.id));
      // Every other organizer's pending claim on this event is refused with it.
      const superseded = await tx
        .update(eventClaims)
        .set({ status: "rejected", decidedBy: userId, decidedAt })
        .where(
          and(
            eq(eventClaims.eventId, event.id),
            eq(eventClaims.status, "pending"),
            ne(eventClaims.id, claim.id),
          ),
        )
        .returning({ id: eventClaims.id });

      await writeAudit(tx, {
        actorId: userId,
        actorRole: "admin",
        action: "claim.approved",
        entityType: "event_claim",
        entityId: claim.id,
        metadata: { relatedId: event.id },
      });
      // The former state, to undo a transfer if needed: no organizer, and the old button.
      await writeAudit(tx, {
        actorId: userId,
        actorRole: "admin",
        action: "event.claimed",
        entityType: "event",
        entityId: event.id,
        metadata: {
          relatedId: claim.organizerId,
          from: event.ctaMode,
          to: input.switchToRegister ? "register" : event.ctaMode,
        },
      });
      for (const other of superseded)
        await writeAudit(tx, {
          actorId: userId,
          actorRole: "admin",
          action: "claim.superseded",
          entityType: "event_claim",
          entityId: other.id,
          metadata: { relatedId: claim.id },
        });

      if (recipient) {
        const to = toRecipient(recipient);
        const title = await titleFor(tx, event.id, event.contentLocale, to.locale);
        const key = `claim-approved:${claim.id}`;
        await enqueue(
          tx,
          "claim-approved",
          to.email,
          {
            eventId: event.id,
            eventTitle: title,
          },
          { locale: to.locale, priority: "notice", dedupeKey: key },
        );
        await enqueueDecisionNotice(tx, {
          userId: recipient.userId,
          locale: to.locale,
          kind: "claimApproved",
          key,
          title,
          eventId: event.id,
        });
      }
      if (superseded.length) {
        const others = await owners(tx).where(
          and(eq(eventClaims.eventId, event.id), ne(eventClaims.id, claim.id)),
        );
        const supersededIds = new Set(superseded.map((row) => row.id));
        for (const row of others.filter((entry) => supersededIds.has(entry.claimId))) {
          const to = toRecipient(row);
          const title = await titleFor(tx, event.id, event.contentLocale, to.locale);
          const key = `claim-rejected:${row.claimId}`;
          await enqueue(
            tx,
            "claim-rejected",
            to.email,
            {
              eventTitle: title,
              reason: null,
            },
            { locale: to.locale, priority: "notice", dedupeKey: key },
          );
          await enqueueDecisionNotice(tx, {
            userId: row.userId,
            locale: to.locale,
            kind: "claimRejected",
            key,
            title,
            eventId: event.id,
            eventSlug: event.slug,
          });
        }
      }
      return { event, organizerId: claim.organizerId, emailed: true };
    });

    if (decided.emailed) kickOutbox();
    if (decided.organizerId) {
      // The organizer's page and lists now include the event; its page shows them.
      updateTag(organizerTag(decided.organizerId));
      if (decided.event.status === "published" || decided.event.status === "cancelled")
        invalidatePublicEvent(decided.event);
    }
    return ok({ claimId: input.claimId, decision: input.decision });
  },
});
