"use server";

import { asc, eq, inArray } from "drizzle-orm";
import { headers } from "next/headers";

import type { Transaction } from "@/db";
import { eventDays, events, eventTranslations } from "@/db/schema/events";
import { optionRequestEvents, optionRequests } from "@/db/schema/options";
import { trackServer } from "@/lib/analytics/server";
import { writeAudit } from "@/lib/audit";
import { requireEventAccess } from "@/lib/authz";
import { invalidatePublicEvent } from "@/lib/cache/invalidate";
import { EVENTS } from "@/lib/config";
import { AppError } from "@/lib/errors/app-error";
import { fail, ok } from "@/lib/errors/result";
import { createSafeAction } from "@/lib/safe-action";
import { isPendingStatus } from "@/features/options/lib/status";

import {
  allowDraft,
  loadCandidate,
  lockApprovedOrganizer,
  lockEvent,
  slugSuffix,
  submissionSlug,
  type LockedEvent,
} from "./authoring";
import { generateEventSlug } from "./lib/slug";
import { canTransitionEvent } from "./lib/status";
import { submissionIssues } from "./lib/submission";
import { copyQuestions } from "./questions";
import { cancelEventSchema, eventIdSchema } from "./schemas";

const guard = ({ eventId }: { eventId: string }) => requireEventAccess(eventId, "manage");

/** Locks an organizer's event that may move to `to`; refuses anything else. */
async function lockForTransition(
  tx: Transaction,
  eventId: string,
  to: "submitted" | "draft" | "cancelled",
): Promise<LockedEvent & { organizerId: string }> {
  const event = await lockEvent(tx, eventId);
  const { organizerId } = event;
  if (!organizerId || !canTransitionEvent(event.status, to, "organizer"))
    throw new AppError("INVALID_TRANSITION");
  await lockApprovedOrganizer(tx, organizerId);
  return { ...event, organizerId };
}

/** Draft or rejected → submitted, once complete. Not public until an administrator publishes it. */
export const submitEventAction = createSafeAction({
  name: "events.submit",
  schema: eventIdSchema,
  guard,
  async handler({ eventId }, { userId }) {
    if (!userId) return fail("UNAUTHENTICATED");
    const { db } = await import("@/db");
    const from = await db.transaction(async (tx) => {
      const event = await lockForTransition(tx, eventId, "submitted");
      const candidate = await loadCandidate(tx, eventId);
      const title = candidate.translations.find(
        (entry) => entry.locale === candidate.contentLocale,
      )?.title;
      if (!title || submissionIssues(candidate, new Date()).length)
        throw new AppError("EVENT_INCOMPLETE");
      await tx
        .update(events)
        .set({
          status: "submitted",
          submittedAt: new Date(),
          moderationReason: null,
          slug: submissionSlug(event, title),
        })
        .where(eq(events.id, eventId));
      await writeAudit(tx, {
        actorId: userId,
        actorRole: "user",
        action: "event.submitted",
        entityType: "event",
        entityId: eventId,
      });
      return event.status;
    });
    trackServer((await headers()).get("dnt"), "event_submitted", {
      resubmission: from === "rejected",
    });
    return ok({ eventId, status: "submitted" as const });
  },
});

/** A submission still waiting for review goes back to draft, to be edited. */
export const withdrawSubmissionAction = createSafeAction({
  name: "events.withdrawSubmission",
  schema: eventIdSchema,
  guard,
  async handler({ eventId }, { userId }) {
    if (!userId) return fail("UNAUTHENTICATED");
    const { db } = await import("@/db");
    await db.transaction(async (tx) => {
      await lockForTransition(tx, eventId, "draft");
      await tx
        .update(events)
        .set({ status: "draft", submittedAt: null })
        .where(eq(events.id, eventId));
      await writeAudit(tx, {
        actorId: userId,
        actorRole: "user",
        action: "event.submission_withdrawn",
        entityType: "event",
        entityId: eventId,
      });
    });
    return ok({ eventId, status: "draft" as const });
  },
});

/**
 * Published → cancelled, with the organizer's reason in the audit log. The public page
 * shows the event as cancelled at once; every confirmed registrant is emailed once.
 */
export const cancelEventAction = createSafeAction({
  name: "events.cancel",
  schema: cancelEventSchema,
  guard,
  async handler({ eventId, reason }, { userId }) {
    if (!userId) return fail("UNAUTHENTICATED");
    // Lazy: the outbox opens the database pool on import (builds have no database).
    const [{ db }, { notifyEventCancelled }, { notifyEventCancelledPush }, { kickOutbox }] =
      await Promise.all([
        import("@/db"),
        import("@/lib/email/event-cancelled"),
        import("@/lib/push/event-notices"),
        import("@/lib/email/kick"),
      ]);
    const { event, notified, pushed } = await db.transaction(async (tx) => {
      const locked = await lockForTransition(tx, eventId, "cancelled");
      await tx.update(events).set({ status: "cancelled" }).where(eq(events.id, eventId));
      await writeAudit(tx, {
        actorId: userId,
        actorRole: "user",
        action: "event.cancelled",
        entityType: "event",
        entityId: eventId,
        metadata: { reason },
      });
      const pushed = await notifyEventCancelledPush(tx, eventId);
      return { event: locked, notified: await notifyEventCancelled(tx, eventId), pushed };
    });
    if (notified.queued > 0 || pushed.queued > 0) kickOutbox();
    invalidatePublicEvent(event);
    return ok({ eventId, status: "cancelled" as const });
  },
});

/**
 * Deletes a draft for good, with its texts, days and questions. An option request still
 * waiting for the agency's call goes with it; once an option was paid or active the event
 * is the record of that deal, so it stays.
 */
export const deleteDraftAction = createSafeAction({
  name: "events.deleteDraft",
  schema: eventIdSchema,
  guard,
  async handler({ eventId }, { userId }) {
    if (!userId) return fail("UNAUTHENTICATED");
    const { db } = await import("@/db");
    await db.transaction(async (tx) => {
      const event = await lockEvent(tx, eventId);
      if (event.status !== "draft" || event.publishedAt || !event.organizerId)
        throw new AppError("INVALID_TRANSITION");
      await lockApprovedOrganizer(tx, event.organizerId);
      const requests = await tx
        .select({
          id: optionRequests.id,
          status: optionRequests.status,
          paidAt: optionRequests.paidAt,
          activatedAt: optionRequests.activatedAt,
          invoiceNumber: optionRequests.invoiceNumber,
        })
        .from(optionRequests)
        .where(eq(optionRequests.eventId, eventId))
        .for("update");
      const isDeal = (request: (typeof requests)[number]) =>
        request.status === "active" ||
        request.status === "paid" ||
        request.paidAt !== null ||
        request.activatedAt !== null ||
        request.invoiceNumber !== null;
      if (requests.some(isDeal)) throw new AppError("DRAFT_HAS_OPTION");
      if (requests.length > 0) {
        const ids = requests.map((request) => request.id);
        await tx
          .delete(optionRequestEvents)
          .where(inArray(optionRequestEvents.optionRequestId, ids));
        await tx.delete(optionRequests).where(inArray(optionRequests.id, ids));
      }
      for (const request of requests.filter(({ status }) => isPendingStatus(status)))
        await writeAudit(tx, {
          actorId: userId,
          actorRole: "user",
          action: "option_request.cancelled",
          entityType: "option_request",
          entityId: request.id,
          metadata: { relatedId: eventId, from: request.status, to: "cancelled" },
        });
      await tx.delete(events).where(eq(events.id, eventId));
      await writeAudit(tx, {
        actorId: userId,
        actorRole: "user",
        action: "event.draft_deleted",
        entityType: "event",
        entityId: eventId,
      });
    });
    return ok({ eventId });
  },
});

/**
 * A new draft with the same content, dates and settings. Not copied: status, address,
 * registrations, review history and paid options.
 */
export const duplicateEventAction = createSafeAction({
  name: "events.duplicate",
  schema: eventIdSchema,
  guard,
  async handler({ eventId }, { userId }) {
    if (!userId) return fail("UNAUTHENTICATED");
    const { db } = await import("@/db");
    const [source] = await db.select().from(events).where(eq(events.id, eventId)).limit(1);
    if (!source) return fail("NOT_FOUND");
    if (!source.organizerId) return fail("FORBIDDEN");
    if (!(await allowDraft(source.organizerId))) return fail("RATE_LIMITED");
    const copyId = await db.transaction(async (tx) => {
      await lockApprovedOrganizer(tx, source.organizerId ?? "");
      const [translations, days] = await Promise.all([
        tx.select().from(eventTranslations).where(eq(eventTranslations.eventId, eventId)).limit(3),
        tx
          .select()
          .from(eventDays)
          .where(eq(eventDays.eventId, eventId))
          .orderBy(asc(eventDays.dayDate))
          .limit(EVENTS.daysPageSize),
      ]);
      const main =
        translations.find((entry) => entry.locale === source.contentLocale) ?? translations[0];
      if (!main) throw new Error("Event without translation");
      const [copy] = await tx
        .insert(events)
        .values({
          slug: generateEventSlug(main.title, slugSuffix()),
          organizerId: source.organizerId,
          createdBy: userId,
          status: "draft",
          contentLocale: source.contentLocale,
          domainId: source.domainId,
          eventTypeId: source.eventTypeId,
          cityId: source.cityId,
          venueName: source.venueName,
          venueAddress: source.venueAddress,
          latitude: source.latitude,
          longitude: source.longitude,
          isOnline: source.isOnline,
          timezone: source.timezone,
          startsAt: source.startsAt,
          endsAt: source.endsAt,
          coverPublicId: source.coverPublicId,
          websiteUrl: source.websiteUrl,
          entryType: source.entryType,
          priceText: source.priceText,
          capacity: source.capacity,
          showRegisteredCount: source.showRegisteredCount,
          registrationOpensAt: source.registrationOpensAt,
          registrationClosesAt: source.registrationClosesAt,
          seekingSponsors: source.seekingSponsors,
          sponsorContactName: source.sponsorContactName,
          sponsorContactEmail: source.sponsorContactEmail,
        })
        .returning({ id: events.id });
      if (!copy) throw new Error("Event copy was not created");
      await tx.insert(eventTranslations).values(
        translations.map(({ locale, title, summary, description, program, targetAudience }) => ({
          eventId: copy.id,
          locale,
          title,
          summary,
          description,
          program,
          targetAudience,
        })),
      );
      await tx.insert(eventDays).values(
        days.map(({ dayDate, startsAt, endsAt, label }) => ({
          eventId: copy.id,
          dayDate,
          startsAt,
          endsAt,
          label,
        })),
      );
      await copyQuestions(tx, eventId, copy.id);
      await writeAudit(tx, {
        actorId: userId,
        actorRole: "user",
        action: "event.duplicated",
        entityType: "event",
        entityId: copy.id,
        metadata: { relatedId: eventId },
      });
      return copy.id;
    });
    trackServer((await headers()).get("dnt"), "event_draft_created", { duplicate: true });
    return ok({ eventId: copyId });
  },
});
