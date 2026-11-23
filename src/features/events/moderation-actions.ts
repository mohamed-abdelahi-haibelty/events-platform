"use server";

import { eq } from "drizzle-orm";

import { user } from "@/db/schema/auth";
import { events, eventTranslations } from "@/db/schema/events";
import { organizers } from "@/db/schema/organizers";
import { writeAudit } from "@/lib/audit";
import { requireAdmin } from "@/lib/authz";
import { invalidatePublicEvent } from "@/lib/cache/invalidate";
import type { Locale } from "@/lib/config";
import { fail, ok } from "@/lib/errors/result";
import { createSafeAction } from "@/lib/safe-action";

import { lockApprovedOrganizer } from "./authoring";
import { eventCanonicalUrl } from "./calendar-entry";
import { canDecideEvent, planEventDecision } from "./lib/moderation";
import { shareTargets } from "./lib/share";
import { eventDecisionSchema } from "./schemas";

/**
 * An administrator publishes, returns, confirms, unpublishes or cancels an event. The
 * status, the audit row (with the reason) and the organizer's email commit together;
 * then every public page that shows the event is refreshed.
 */
export const decideEventAction = createSafeAction({
  name: "events.moderate",
  schema: eventDecisionSchema,
  guard: requireAdmin,
  async handler(input, { userId, locale }) {
    if (!userId) return fail("UNAUTHENTICATED");
    // Lazy: the outbox opens the database pool on import (builds have no database).
    const [
      { db },
      { enqueue },
      { kickOutbox },
      { notifyEventCancelled },
      { notifyEventCancelledPush },
    ] = await Promise.all([
      import("@/db"),
      import("@/lib/email/outbox"),
      import("@/lib/email/kick"),
      import("@/lib/email/event-cancelled"),
      import("@/lib/push/event-notices"),
    ]);
    const plan = planEventDecision(input.decision);
    const reason = plan.needsReason ? (input.reason ?? null) : null;

    const decided = await db.transaction(async (tx) => {
      const [current] = await tx
        .select({
          slug: events.slug,
          status: events.status,
          recheckRequestedAt: events.recheckRequestedAt,
          organizerId: events.organizerId,
          contentLocale: events.contentLocale,
          ownerId: user.id,
          ownerEmail: user.email,
          ownerLocale: user.locale,
        })
        .from(events)
        .leftJoin(organizers, eq(organizers.id, events.organizerId))
        .leftJoin(user, eq(user.id, organizers.ownerUserId))
        .where(eq(events.id, input.eventId))
        .limit(1)
        .for("update", { of: events });
      if (!current) return fail("NOT_FOUND");
      const state = { status: current.status, recheckPending: current.recheckRequestedAt !== null };
      if (!canDecideEvent(state, input.decision)) return fail("INVALID_TRANSITION");
      // Moderation checks the organizer is real; events without one are handled elsewhere.
      if (input.decision === "publish") {
        if (!current.organizerId) return fail("ORGANIZER_NOT_APPROVED");
        await lockApprovedOrganizer(tx, current.organizerId);
      }
      // The trigger sets `published_at` once and freezes the slug from then on.
      await tx
        .update(events)
        .set({
          status: plan.to,
          moderationReason: reason,
          recheckRequestedAt: null,
        })
        .where(eq(events.id, input.eventId));
      await writeAudit(tx, {
        actorId: userId,
        actorRole: "admin",
        action: plan.audit,
        entityType: "event",
        entityId: input.eventId,
        metadata: reason ? { reason } : {},
      });
      if (plan.email && current.ownerEmail && current.ownerId) {
        const recipientLocale = (current.ownerLocale ?? locale) as Locale;
        const translations = await tx
          .select({ locale: eventTranslations.locale, title: eventTranslations.title })
          .from(eventTranslations)
          .where(eq(eventTranslations.eventId, input.eventId))
          .limit(3);
        const eventTitle = (
          translations.find((entry) => entry.locale === recipientLocale) ??
          translations.find((entry) => entry.locale === current.contentLocale) ??
          translations[0]
        )?.title;
        if (!eventTitle) throw new Error("Event without translation");
        const options = {
          locale: recipientLocale,
          priority: "notice" as const,
          dedupeKey: `${plan.audit}:${input.eventId}:${Date.now()}`,
        };
        if (plan.email === "event-published") {
          const eventUrl = eventCanonicalUrl(current.slug, recipientLocale);
          const { whatsapp, facebook, telegram, x } = shareTargets(eventTitle, eventUrl);
          await enqueue(
            tx,
            plan.email,
            current.ownerEmail,
            { eventTitle, eventUrl, share: { whatsapp, facebook, telegram, x } },
            options,
          );
        }
        if (plan.email === "event-returned" && reason)
          await enqueue(
            tx,
            plan.email,
            current.ownerEmail,
            { eventId: input.eventId, eventTitle, reason },
            options,
          );
        const { enqueueDecisionNotice } = await import("@/lib/push/decision-notices");
        await enqueueDecisionNotice(tx, {
          userId: current.ownerId,
          locale: recipientLocale,
          key: options.dedupeKey,
          kind: plan.email === "event-published" ? "eventPublished" : "eventReturned",
          eventId: input.eventId,
          title: eventTitle,
        });
      }
      // Every confirmed registrant of a cancelled event is told once (email, in-app, push).
      const notified =
        plan.to === "cancelled"
          ? (await notifyEventCancelledPush(tx, input.eventId)).queued +
            (await notifyEventCancelled(tx, input.eventId)).queued
          : 0;
      return ok({
        slug: current.slug,
        emailed: (plan.email !== null && !!current.ownerEmail) || notified > 0,
      });
    });
    if (!decided.ok) return decided;
    if (decided.value.emailed) kickOutbox();
    // Calendar, landings, sitemap, organizer page and the event page, by tag.
    invalidatePublicEvent({ id: input.eventId, slug: decided.value.slug });
    return ok({ eventId: input.eventId, status: plan.to });
  },
});
