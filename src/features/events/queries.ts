import "server-only";
import { and, asc, eq, gt, isNull } from "drizzle-orm";
import { events, eventDays, eventTranslations } from "@/db/schema/events";
import { requireEventAccess } from "@/lib/authz";
import { organizers } from "@/db/schema/organizers";
import { EVENTS } from "@/lib/config";
import { z } from "zod";
import { AppError } from "@/lib/errors/app-error";

/** Internal editor read, uncached and authorized for each call. */
export async function getEventForOwner(eventId: string, afterDay?: string) {
  const access = await requireEventAccess(eventId, "manage");
  if (!access.ok) throw new AppError(access.code);
  if (afterDay !== undefined && !z.iso.date().safeParse(afterDay).success)
    throw new AppError("VALIDATION_FAILED");
  const { db } = await import("@/db");
  const [event] = await db
    .select({
      id: events.id,
      slug: events.slug,
      organizerId: events.organizerId,
      status: events.status,
      moderationReason: events.moderationReason,
      domainId: events.domainId,
      eventTypeId: events.eventTypeId,
      cityId: events.cityId,
      venueName: events.venueName,
      venueAddress: events.venueAddress,
      latitude: events.latitude,
      longitude: events.longitude,
      timezone: events.timezone,
      startsAt: events.startsAt,
      endsAt: events.endsAt,
      coverPublicId: events.coverPublicId,
      websiteUrl: events.websiteUrl,
      sourceLabel: events.sourceLabel,
      sourceUrl: events.sourceUrl,
      entryType: events.entryType,
      priceText: events.priceText,
      capacity: events.capacity,
      registeredCount: events.registeredCount,
      showRegisteredCount: events.showRegisteredCount,
      registrationOpensAt: events.registrationOpensAt,
      registrationClosesAt: events.registrationClosesAt,
      ctaMode: events.ctaMode,
      ctaUrl: events.ctaUrl,
      seekingSponsors: events.seekingSponsors,
      sponsorContactName: events.sponsorContactName,
      sponsorContactEmail: events.sponsorContactEmail,
      qrEnabled: events.qrEnabled,
      cardTemplateId: events.cardTemplateId,
      publishedAt: events.publishedAt,
    })
    .from(events)
    .leftJoin(organizers, eq(events.organizerId, organizers.id))
    .where(
      and(
        eq(events.id, eventId),
        access.value.organizerId === null
          ? isNull(events.organizerId)
          : and(
              eq(events.organizerId, access.value.organizerId),
              eq(organizers.ownerUserId, access.value.userId),
              eq(organizers.status, "approved"),
            ),
      ),
    )
    .limit(1);
  if (!event) return null;
  const [translations, days] = await Promise.all([
    db
      .select({
        locale: eventTranslations.locale,
        title: eventTranslations.title,
        summary: eventTranslations.summary,
        description: eventTranslations.description,
        program: eventTranslations.program,
        targetAudience: eventTranslations.targetAudience,
      })
      .from(eventTranslations)
      .where(eq(eventTranslations.eventId, eventId))
      .orderBy(asc(eventTranslations.locale))
      .limit(3),
    db
      .select({
        id: eventDays.id,
        dayDate: eventDays.dayDate,
        startsAt: eventDays.startsAt,
        endsAt: eventDays.endsAt,
        label: eventDays.label,
      })
      .from(eventDays)
      .where(
        and(
          eq(eventDays.eventId, eventId),
          afterDay === undefined ? undefined : gt(eventDays.dayDate, afterDay),
        ),
      )
      .orderBy(asc(eventDays.dayDate))
      .limit(EVENTS.daysPageSize + 1),
  ]);
  const page = days.slice(0, EVENTS.daysPageSize);
  return {
    ...event,
    translations,
    days: page,
    nextDayCursor: days.length > EVENTS.daysPageSize ? (page.at(-1)?.dayDate ?? null) : null,
  };
}
