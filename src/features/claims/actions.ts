"use server";

import { eq, sql } from "drizzle-orm";

import { user } from "@/db/schema/auth";
import { eventClaims } from "@/db/schema/claims";
import { events, eventTranslations } from "@/db/schema/events";
import { organizers } from "@/db/schema/organizers";
import { writeAudit } from "@/lib/audit";
import { requireUser } from "@/lib/authz";
import { verifyUpload } from "@/lib/cloudinary/server";
import { CLAIMS, type Locale } from "@/lib/config";
import { serverEnv } from "@/lib/env";
import { AppError } from "@/lib/errors/app-error";
import { fail, ok } from "@/lib/errors/result";
import { consumeRateLimit, rateLimitKey } from "@/lib/rate-limit";
import { createSafeAction } from "@/lib/safe-action";

import { claimRefusal } from "./lib/rules";
import { submitClaimSchema } from "./schemas";

async function allowClaim(userId: string) {
  const secret = serverEnv.BETTER_AUTH_SECRET;
  if (!secret) throw new Error("BETTER_AUTH_SECRET is not set");
  const { db } = await import("@/db");
  const key = rateLimitKey("event-claim", userId, secret);
  return (await consumeRateLimit(db, key, CLAIMS.submissionsPerHour, 3600)).allowed;
}

/**
 * An organizer (approved, or whose application is pending) claims an event added by
 * the platform: a message and optional private evidence. One pending claim per
 * organizer per event. The claim, its audit row and the confirmation email commit
 * together; administrators decide in the claims queue.
 */
export const submitClaimAction = createSafeAction({
  name: "claims.submit",
  schema: submitClaimSchema,
  guard: requireUser,
  async handler(input, { userId, locale }) {
    if (!userId) return fail("UNAUTHENTICATED");
    // Lazy: the outbox opens the database pool on import (builds have no database).
    const [{ db }, { enqueue }, { kickOutbox }] = await Promise.all([
      import("@/db"),
      import("@/lib/email/outbox"),
      import("@/lib/email/kick"),
    ]);
    const [claimant] = await db
      .select({ email: user.email, locale: user.locale, completed: user.profileCompletedAt })
      .from(user)
      .where(eq(user.id, userId))
      .limit(1);
    if (!claimant?.completed) return fail("FORBIDDEN");
    if (!(await allowClaim(userId))) return fail("RATE_LIMITED");
    let evidence: { publicId: string; format: string } | null = null;
    if (input.evidencePublicId) {
      const verified = await verifyUpload("private_document", input.evidencePublicId, userId);
      if (!verified.ok) return verified;
      evidence = verified.value;
    }

    const claimed = await db.transaction(async (tx) => {
      // The event row serialises claims with their approval (which locks it to update).
      const [event] = await tx
        .select({
          status: events.status,
          slug: events.slug,
          organizerId: events.organizerId,
          contentLocale: events.contentLocale,
        })
        .from(events)
        .where(eq(events.id, input.eventId))
        .limit(1)
        .for("share");
      const [organizer] = await tx
        .select({ id: organizers.id, name: organizers.name, status: organizers.status })
        .from(organizers)
        .where(eq(organizers.ownerUserId, userId))
        .limit(1)
        .for("share");
      const refusal = claimRefusal({
        event: event ?? null,
        organizerStatus: organizer?.status ?? null,
        hasPendingClaim: false,
      });
      if (refusal) throw new AppError(refusal);
      if (!organizer || !event) throw new AppError("EVENT_NOT_CLAIMABLE");
      const [created] = await tx
        .insert(eventClaims)
        .values({
          eventId: input.eventId,
          organizerId: organizer.id,
          message: input.message,
          evidencePublicId: evidence?.publicId ?? null,
          evidenceFormat: evidence?.format ?? null,
          submittedBy: userId,
        })
        .onConflictDoNothing({
          target: [eventClaims.eventId, eventClaims.organizerId],
          where: sql`${eventClaims.status} = 'pending'`,
        })
        .returning({ id: eventClaims.id });
      if (!created) throw new AppError("CLAIM_PENDING");
      await writeAudit(tx, {
        actorId: userId,
        actorRole: "user",
        action: "claim.submitted",
        entityType: "event_claim",
        entityId: created.id,
        metadata: { relatedId: input.eventId },
      });
      const recipientLocale = (claimant.locale ?? locale) as Locale;
      const titles = await tx
        .select({ locale: eventTranslations.locale, title: eventTranslations.title })
        .from(eventTranslations)
        .where(eq(eventTranslations.eventId, input.eventId))
        .limit(3);
      const eventTitle = (
        titles.find((entry) => entry.locale === recipientLocale) ??
        titles.find((entry) => entry.locale === event.contentLocale) ??
        titles[0]
      )?.title;
      if (!eventTitle) throw new Error("Event without translation");
      await enqueue(
        tx,
        "claim-received",
        claimant.email,
        {
          eventTitle,
          eventSlug: event.slug,
          organizationName: organizer.name,
          organizerApproved: organizer.status === "approved",
        },
        { locale: recipientLocale, priority: "notice", dedupeKey: `claim-received:${created.id}` },
      );
      return created.id;
    });
    kickOutbox();
    return ok({ claimId: claimed });
  },
});
