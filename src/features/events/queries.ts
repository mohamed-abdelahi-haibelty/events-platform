import "server-only";
import { asc, eq } from "drizzle-orm";
import { events, eventDays, eventTranslations } from "@/db/schema/events";
import { requireEventAccess } from "@/lib/authz";
import { AppError } from "@/lib/errors/app-error";

/** Internal editor read, uncached and authorized for each call. */
export async function getEventForOwner(eventId: string) {
  const access = await requireEventAccess(eventId, "manage");
  if (!access.ok) throw new AppError(access.code);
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
    .where(eq(events.id, eventId))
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
      .where(eq(eventDays.eventId, eventId))
      .orderBy(asc(eventDays.dayDate))
      .limit(366),
  ]);
  return { ...event, translations, days };
}
