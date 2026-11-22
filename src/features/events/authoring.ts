import "server-only";
import { and, asc, eq, isNull, notInArray } from "drizzle-orm";
import { sql } from "drizzle-orm";
import { randomBytes } from "node:crypto";

import type { Transaction } from "@/db";
import { eventDays, events, eventTranslations } from "@/db/schema/events";
import { organizers } from "@/db/schema/organizers";
import { cities, domains, eventTypes } from "@/db/schema/taxonomy";
import { EVENT_AUTHORING, EVENTS } from "@/lib/config";
import { serverEnv } from "@/lib/env";
import { AppError } from "@/lib/errors/app-error";
import { consumeRateLimit, rateLimitKey } from "@/lib/rate-limit";

import type { BuiltDay } from "./lib/days";
import { generateEventSlug, resolveEventSlug } from "./lib/slug";
import type { SubmissionCandidate } from "./lib/submission";

/** New drafts (created or duplicated) are limited per organizer and hour. */
export async function allowDraft(organizerId: string) {
  const secret = serverEnv.BETTER_AUTH_SECRET;
  if (!secret) throw new Error("BETTER_AUTH_SECRET is not set");
  const { db } = await import("@/db");
  const key = rateLimitKey("event-draft", organizerId, secret);
  return (await consumeRateLimit(db, key, EVENT_AUTHORING.draftsPerHour, 3600)).allowed;
}

/** The random part of a new event address (the title gives the rest). */
export function slugSuffix() {
  return randomBytes(6).toString("hex").slice(0, 8);
}

/** The organizer must still be approved when the write commits (suspension races). */
export async function lockApprovedOrganizer(tx: Transaction, organizerId: string) {
  const [row] = await tx
    .select({ id: organizers.id })
    .from(organizers)
    .where(and(eq(organizers.id, organizerId), eq(organizers.status, "approved")))
    .limit(1)
    .for("share");
  if (!row) throw new AppError("ORGANIZER_NOT_APPROVED");
}

/** The event row as the editor's write paths need it, locked for the transaction. */
export async function lockEvent(tx: Transaction, eventId: string) {
  const [event] = await tx
    .select({
      id: events.id,
      slug: events.slug,
      status: events.status,
      organizerId: events.organizerId,
      publishedAt: events.publishedAt,
      contentLocale: events.contentLocale,
      timezone: events.timezone,
      startsAt: events.startsAt,
      endsAt: events.endsAt,
      domainId: events.domainId,
      eventTypeId: events.eventTypeId,
      cityId: events.cityId,
      venueName: events.venueName,
      venueAddress: events.venueAddress,
      latitude: events.latitude,
      longitude: events.longitude,
      isOnline: events.isOnline,
      capacity: events.capacity,
      registeredCount: events.registeredCount,
      registrationOpensAt: events.registrationOpensAt,
      registrationClosesAt: events.registrationClosesAt,
      coverPublicId: events.coverPublicId,
      ctaMode: events.ctaMode,
    })
    .from(events)
    .where(eq(events.id, eventId))
    .limit(1)
    .for("update");
  if (!event) throw new AppError("NOT_FOUND");
  return event;
}
export type LockedEvent = Awaited<ReturnType<typeof lockEvent>>;

export async function listDays(tx: Transaction, eventId: string) {
  return tx
    .select({ dayDate: eventDays.dayDate, startsAt: eventDays.startsAt, endsAt: eventDays.endsAt })
    .from(eventDays)
    .where(eq(eventDays.eventId, eventId))
    .orderBy(asc(eventDays.dayDate))
    .limit(EVENTS.daysPageSize);
}

/** Days are updated in place by date (their ids stay for check-ins); others are removed. */
export async function replaceDays(tx: Transaction, eventId: string, days: BuiltDay[]) {
  await tx
    .insert(eventDays)
    .values(days.map((day) => ({ ...day, eventId })))
    .onConflictDoUpdate({
      target: [eventDays.eventId, eventDays.dayDate],
      set: {
        startsAt: sql`excluded.starts_at`,
        endsAt: sql`excluded.ends_at`,
        label: sql`excluded.label`,
        updatedAt: new Date(),
      },
    });
  await tx.delete(eventDays).where(
    and(
      eq(eventDays.eventId, eventId),
      notInArray(
        eventDays.dayDate,
        days.map((day) => day.dayDate),
      ),
    ),
  );
}

const TAXONOMY = { domain: domains, type: eventTypes, city: cities } as const;

/** Throws (rolling back) unless the entry can be chosen today: active and not merged. */
/** A picker omits inactive options, so a blank selection keeps an assigned inactive entry. */
export async function eventTaxonomyChoice(
  tx: Transaction,
  list: keyof typeof TAXONOMY,
  requested: string | null,
  current: string | null,
) {
  if (requested === current) return current;
  const id = requested ?? current;
  if (id === null) return null;
  const table = TAXONOMY[list];
  const [row] = await tx
    .select({ id: table.id })
    .from(table)
    .where(and(eq(table.id, id), eq(table.isActive, true), isNull(table.mergedIntoId)))
    .limit(1)
    .for("share");
  if (requested && !row) throw new AppError("VALIDATION_FAILED");
  return row ? requested : current;
}

/** Everything submission rules read, from the locked event. */
export async function loadCandidate(tx: Transaction, eventId: string) {
  const [event] = await tx
    .select({
      contentLocale: events.contentLocale,
      domainId: events.domainId,
      eventTypeId: events.eventTypeId,
      cityId: events.cityId,
      venueName: events.venueName,
      isOnline: events.isOnline,
      seekingSponsors: events.seekingSponsors,
      sponsorContactName: events.sponsorContactName,
      sponsorContactEmail: events.sponsorContactEmail,
      startsAt: events.startsAt,
      endsAt: events.endsAt,
      timezone: events.timezone,
      entryType: events.entryType,
      capacity: events.capacity,
      registeredCount: events.registeredCount,
      registrationOpensAt: events.registrationOpensAt,
      registrationClosesAt: events.registrationClosesAt,
      ctaMode: events.ctaMode,
      ctaUrl: events.ctaUrl,
    })
    .from(events)
    .where(eq(events.id, eventId))
    .limit(1);
  if (!event) throw new AppError("NOT_FOUND");
  const [translations, days] = await Promise.all([
    tx
      .select({
        locale: eventTranslations.locale,
        title: eventTranslations.title,
        summary: eventTranslations.summary,
        description: eventTranslations.description,
      })
      .from(eventTranslations)
      .where(eq(eventTranslations.eventId, eventId))
      .limit(3),
    listDays(tx, eventId),
  ]);
  return { ...event, translations, days } satisfies SubmissionCandidate;
}

/** The address follows the title until the first publication, then never changes. */
export function submissionSlug(event: LockedEvent, title: string) {
  const suffix = event.slug.split("-").at(-1) ?? "";
  const current = /^[a-z0-9]{6,12}$/.test(suffix) && generateEventSlug(title, suffix);
  return current === event.slug ? event.slug : resolveEventSlug(event, title, slugSuffix());
}
