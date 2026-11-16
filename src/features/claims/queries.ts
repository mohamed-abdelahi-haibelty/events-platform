import "server-only";

import { and, eq, sql } from "drizzle-orm";
import { eventClaims } from "@/db/schema/claims";
import { events, eventTranslations } from "@/db/schema/events";
import { organizers } from "@/db/schema/organizers";
import { requireUser } from "@/lib/authz";
import type { Locale } from "@/lib/config";
import { AppError } from "@/lib/errors/app-error";

/**
 * The claim page of one event, for the signed-in user: the event (when it is one added
 * by the platform), their organizer record and their pending claim on it. Private,
 * uncached, authorized on every call.
 */
export async function getClaimPage(slug: string, locale: Locale) {
  const actor = await requireUser();
  if (!actor.ok) throw new AppError(actor.code);
  if (!/^[\p{L}\p{N}]+(-[\p{L}\p{N}]+)*$/u.test(slug) || slug.length > 200) return null;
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
  const [event] = await db
    .select({
      id: events.id,
      slug: events.slug,
      title: translation.title,
      status: events.status,
      organizerId: events.organizerId,
      sourceLabel: events.sourceLabel,
      startsAt: events.startsAt,
      timezone: events.timezone,
      cityId: events.cityId,
      isOnline: events.isOnline,
      coverPublicId: events.coverPublicId,
    })
    .from(events)
    .innerJoinLateral(translation, sql`true`)
    .where(eq(events.slug, slug))
    .limit(1);
  // Only events added by the platform have a claim page.
  if (!event?.sourceLabel || !["published", "cancelled", "archived"].includes(event.status))
    return null;
  const [organizer] = await db
    .select({ id: organizers.id, name: organizers.name, status: organizers.status })
    .from(organizers)
    .where(eq(organizers.ownerUserId, actor.value.userId))
    .limit(1);
  const [pending] = organizer
    ? await db
        .select({ id: eventClaims.id, createdAt: eventClaims.createdAt })
        .from(eventClaims)
        .where(
          and(
            eq(eventClaims.eventId, event.id),
            eq(eventClaims.organizerId, organizer.id),
            eq(eventClaims.status, "pending"),
          ),
        )
        .limit(1)
    : [];
  return { event, organizer: organizer ?? null, pendingClaim: pending ?? null };
}
export type ClaimPage = NonNullable<Awaited<ReturnType<typeof getClaimPage>>>;
