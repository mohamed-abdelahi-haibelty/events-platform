import "server-only";

import { and, count, eq, ne, sql } from "drizzle-orm";
import { z } from "zod";

import { eventClaims } from "@/db/schema/claims";
import { events, eventTranslations } from "@/db/schema/events";
import { organizers } from "@/db/schema/organizers";
import { requireAdmin } from "@/lib/authz";
import type { Locale } from "@/lib/config";
import { AppError } from "@/lib/errors/app-error";

/**
 * One claim as an administrator examines it: the claim, its event (registrations as a
 * count only), the claiming organizer and their verification status, and how many
 * other claims wait on the same event. Uncached, authorized on every call.
 */
export async function getClaimForReview(claimId: string, locale: Locale) {
  const actor = await requireAdmin();
  if (!actor.ok) throw new AppError(actor.code);
  if (!z.uuid().safeParse(claimId).success) return null;
  const { db } = await import("@/db");
  const translation = db
    .select({ title: eventTranslations.title })
    .from(eventTranslations)
    .where(eq(eventTranslations.eventId, events.id))
    .orderBy(
      sql`case when ${eventTranslations.locale} = ${locale} then 0 when ${eventTranslations.locale} = ${events.contentLocale} then 1 else 2 end`,
    )
    .limit(1)
    .as("translation");
  const [row] = await db
    .select({
      id: eventClaims.id,
      status: eventClaims.status,
      message: eventClaims.message,
      hasEvidence: sql<boolean>`${eventClaims.evidencePublicId} is not null`,
      decisionReason: eventClaims.decisionReason,
      decidedAt: eventClaims.decidedAt,
      createdAt: eventClaims.createdAt,
      event: {
        id: events.id,
        slug: events.slug,
        title: translation.title,
        status: events.status,
        organizerId: events.organizerId,
        sourceLabel: events.sourceLabel,
        ctaMode: events.ctaMode,
        registeredCount: events.registeredCount,
        startsAt: events.startsAt,
        timezone: events.timezone,
        coverPublicId: events.coverPublicId,
      },
      organizer: { id: organizers.id, name: organizers.name, status: organizers.status },
    })
    .from(eventClaims)
    .innerJoin(events, eq(events.id, eventClaims.eventId))
    .innerJoinLateral(translation, sql`true`)
    .innerJoin(organizers, eq(organizers.id, eventClaims.organizerId))
    .where(eq(eventClaims.id, claimId))
    .limit(1);
  if (!row) return null;
  const [others] = await db
    .select({ value: count() })
    .from(eventClaims)
    .where(
      and(
        eq(eventClaims.eventId, row.event.id),
        eq(eventClaims.status, "pending"),
        ne(eventClaims.id, claimId),
      ),
    );
  return { ...row, otherPendingClaims: others?.value ?? 0 };
}
export type ClaimReview = NonNullable<Awaited<ReturnType<typeof getClaimForReview>>>;
