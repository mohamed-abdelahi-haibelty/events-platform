import "server-only";

import type { Database, Transaction } from "@/db";

import { and, asc, desc, eq, gte, isNull, lte, or, type SQL, sql } from "drizzle-orm";

import { checkIns } from "@/db/schema/checkins";
import { eventDays, events, eventTranslations } from "@/db/schema/events";
import { organizers } from "@/db/schema/organizers";
import { registrations } from "@/db/schema/registrations";
import { cities, eventTypes } from "@/db/schema/taxonomy";
import { resolveToday } from "@/features/checkin/lib/current-day";
import { getTodayInEventTimezone } from "@/features/events/lib/days";
import { cardTokenSchema } from "@/features/registrations/schemas";
import { localizedName } from "@/features/taxonomy/lib/names";
import { getSession } from "@/lib/authz";
import type { CardColors } from "@/lib/cards/design";
import { deliveryUrl } from "@/lib/cloudinary/url";
import { CARDS, EVENT_AUTHORING, type Locale } from "@/lib/config";
import type { EmailPayload } from "@/lib/email/templates";
import { publicEnv } from "@/lib/env";
import { getPathname } from "@/lib/i18n/navigation";
import { signRegistrationToken } from "@/lib/qr/sign";

import { type CardState, cardState, registrationReference, showsQr } from "./lib/card-view";
import type { CardTemplateConfig } from "./lib/template";

import {
  assignedTemplateJoin,
  cardTemplateColumns,
  cardTemplateData,
  standardTemplateJoin,
} from "./template-read";

type Connection = Database | Transaction;

export { cardTokenSchema };

/** The outer id stays qualified even in a single-table Drizzle projection. */
export function titleIn(locale: Locale | SQL<string>): SQL<string> {
  return sql<string>`(select ${eventTranslations.title} from ${eventTranslations}
    where ${eventTranslations.eventId} = ${events}.${sql.identifier(events.id.name)}
    order by case ${eventTranslations.locale} when ${locale} then 0 when 'fr' then 1 when 'en' then 2 else 3 end
    limit 1)`;
}

/** The language of the title `titleIn` picks, so it is shown with its own font and direction. */
export function titleLocaleIn(locale: Locale | SQL<string>): SQL<Locale> {
  return sql<Locale>`(select ${eventTranslations.locale} from ${eventTranslations}
    where ${eventTranslations.eventId} = ${events}.${sql.identifier(events.id.name)}
    order by case ${eventTranslations.locale} when ${locale} then 0 when 'fr' then 1 when 'en' then 2 else 3 end
    limit 1)`;
}

export const nameColumns = (table: typeof cities | typeof eventTypes) => ({
  slug: table.slug,
  fr: table.nameFr,
  ar: table.nameAr,
  en: table.nameEn,
});

/**
 * A left-joined taxonomy entry. Drizzle types its columns as nullable but returns
 * null for the whole object when the event has no entry.
 */
type Names = { slug: string | null; fr: string | null; ar: string | null; en: string | null };
export const nameOf = (entry: Names | null, locale: Locale) =>
  entry?.slug
    ? localizedName(
        { slug: entry.slug, names: { fr: entry.fr ?? "", ar: entry.ar ?? "", en: entry.en ?? "" } },
        locale,
      )
    : null;

/** Everything a card shows. Personal data limited to the registered first and last name. */
export type CardView = {
  state: CardState;
  /** The participant's live check-in time for the current event day. */
  checkedInAt: Date | null;
  /** The signed QR token for an active card when enabled. */
  qrToken: string | null;
  firstName: string;
  lastName: string;
  reference: string;
  registeredAt: Date;
  cancelledAt: Date | null;
  event: {
    slug: string;
    title: string;
    /** Missing on cards saved on the device by an older version. */
    titleLocale?: Locale;
    typeName: string | null;
    isFree: boolean;
    priceText: string | null;
    startsAt: Date;
    endsAt: Date;
    timeZone: string;
    venue: string | null;
    isOnline: boolean;
    coverPublicId: string | null;
  };
  organizer: { name: string; logoPublicId: string | null } | null;
  template: CardTemplateConfig;
};

/**
 * One card by its link token: anyone holding the link sees it (it is the capability),
 * so the result holds only what the card shows. A malformed token makes no query; a
 * well-formed unknown one is one indexed lookup (unique `card_token`). Never cached.
 */
export async function getCardByToken(
  token: string,
  locale: Locale,
  now: Date = new Date(),
): Promise<CardRecord | null> {
  if (!cardTokenSchema.safeParse(token).success) return null;
  const { db } = await import("@/db");
  return readCard(db, token, locale, now, true);
}

type CardRecord = CardView & {
  registrationId: string;
  ownerId: string | null;
  designRevision: string | null;
  cardColors: CardColors | null;
};

type CheckInCard = {
  id: string;
  status: OwnCard["status"];
  eventStatus: typeof events.$inferSelect.status;
  startsAt: Date;
  endsAt: Date;
  timeZone: string;
};

/** One bounded query for the token or account batch. Only the check-in time is selected. */
async function currentCheckIns(db: Connection, cards: CheckInCard[], now: Date) {
  const candidates = cards.flatMap((card) => {
    if (cardState({ ...card, now, qrEnabled: false }) !== "no_qr") return [];
    const dayDate = getTodayInEventTimezone(card.timeZone, now);
    if (now < card.startsAt && dayDate < getTodayInEventTimezone(card.timeZone, card.startsAt))
      return [];
    return [{ ...card, dayDate }];
  });
  const result = new Map<string, Date>();
  if (!candidates.length) return result;

  const rows = await db
    .select({
      registrationId: registrations.id,
      id: eventDays.id,
      dayDate: eventDays.dayDate,
      startsAt: eventDays.startsAt,
      endsAt: eventDays.endsAt,
      checkedInAt: checkIns.checkedInAt,
    })
    .from(registrations)
    .innerJoin(eventDays, eq(eventDays.eventId, registrations.eventId))
    .leftJoin(
      checkIns,
      and(
        eq(checkIns.registrationId, registrations.id),
        eq(checkIns.eventDayId, eventDays.id),
        isNull(checkIns.removedAt),
      ),
    )
    .where(
      or(
        ...candidates.map((card) =>
          and(
            eq(registrations.id, card.id),
            or(
              eq(eventDays.dayDate, card.dayDate),
              and(lte(eventDays.startsAt, now), gte(eventDays.endsAt, now)),
            ),
          ),
        ),
      ),
    )
    .orderBy(asc(registrations.id), asc(eventDays.dayDate))
    .limit(candidates.length * EVENT_AUTHORING.maxDays);

  const daysByRegistration = Map.groupBy(rows, (day) => day.registrationId);
  for (const card of candidates) {
    const days = daysByRegistration.get(card.id);
    if (!days) continue;
    const today = resolveToday(days, card.timeZone, now);
    if (today.kind === "day") {
      const at = days.find((day) => day.id === today.day.id)?.checkedInAt;
      if (at) result.set(card.id, at);
    }
  }
  return result;
}

/** The card read itself; `sign` adds the QR token (the email only needs to know). */
async function readCard(
  db: Connection,
  token: string,
  locale: Locale,
  now: Date,
  sign: boolean,
): Promise<CardRecord | null> {
  const [row] = await db
    .select({
      id: registrations.id,
      userId: registrations.userId,
      status: registrations.status,
      cancelledAt: registrations.cancelledAt,
      registeredAt: registrations.createdAt,
      qrNonce: registrations.qrNonce,
      firstName: sql<string>`${registrations.sharedProfile} ->> 'first_name'`,
      lastName: sql<string>`${registrations.sharedProfile} ->> 'last_name'`,
      eventId: events.id,
      eventStatus: events.status,
      slug: events.slug,
      title: titleIn(locale),
      titleLocale: titleLocaleIn(locale),
      startsAt: events.startsAt,
      endsAt: events.endsAt,
      timeZone: events.timezone,
      isOnline: events.isOnline,
      venueName: events.venueName,
      entryType: events.entryType,
      priceText: events.priceText,
      coverPublicId: events.coverPublicId,
      addedOrganizerName: events.organizerName,
      organizerName: organizers.name,
      organizerLogo: organizers.logoPublicId,
      city: nameColumns(cities),
      type: nameColumns(eventTypes),
      ...cardTemplateColumns,
    })
    .from(registrations)
    .innerJoin(events, eq(events.id, registrations.eventId))
    .leftJoin(
      organizers,
      and(eq(organizers.id, events.organizerId), eq(organizers.status, "approved")),
    )
    .leftJoin(cities, eq(cities.id, events.cityId))
    .leftJoin(eventTypes, eq(eventTypes.id, events.eventTypeId))
    .leftJoin(standardTemplateJoin.table, standardTemplateJoin.on)
    .leftJoin(assignedTemplateJoin.table, assignedTemplateJoin.on)
    .where(eq(registrations.cardToken, token))
    .limit(1);
  if (!row) return null;

  const checkedInAt = sign ? ((await currentCheckIns(db, [row], now)).get(row.id) ?? null) : null;
  const state = cardState({ ...row, now, checkedInAt });
  const city = nameOf(row.city, locale);
  const organizerName = row.organizerName ?? row.addedOrganizerName;
  return {
    registrationId: row.id,
    ownerId: row.userId,
    state,
    checkedInAt,
    qrToken:
      sign && showsQr(state, row.qrEnabled)
        ? await signRegistrationToken({
            registrationId: row.id,
            eventId: row.eventId,
            nonce: row.qrNonce,
          })
        : null,
    firstName: row.firstName,
    lastName: row.lastName,
    reference: registrationReference(row.id),
    registeredAt: row.registeredAt,
    cancelledAt: row.cancelledAt,
    event: {
      slug: row.slug,
      title: row.title,
      titleLocale: row.titleLocale,
      typeName: nameOf(row.type, locale),
      isFree: row.entryType === "free",
      priceText: row.priceText,
      startsAt: row.startsAt,
      endsAt: row.endsAt,
      timeZone: row.timeZone,
      venue: [row.venueName, city].filter(Boolean).join(", ") || null,
      isOnline: row.isOnline,
      coverPublicId: row.coverPublicId,
    },
    organizer: organizerName
      ? { name: organizerName, logoPublicId: row.organizerLogo ?? null }
      : null,
    ...cardTemplateData(row),
  };
}

/** One entry of the signed-in person's card list (also stored on the device). */
export type OwnCard = {
  cardToken: string;
  status: "confirmed" | "cancelled";
  title: string;
  /** Missing on cards saved on the device by an older version. */
  titleLocale?: Locale;
  startsAt: Date;
  endsAt: Date;
  timeZone: string;
  checkedInAt: Date | null;
  designRevision: string | null;
  cardColors: CardColors | null;
};

/**
 * The signed-in person's cards, newest registration first, at most `CARDS.listLimit`.
 * Private and uncached; an anonymous request returns an empty list without a query.
 */
export async function listOwnCards(locale: Locale, now?: Date): Promise<OwnCard[]> {
  const actor = await getSession();
  if (!actor.ok) return [];
  const { db } = await import("@/db");
  const rows = await db
    .select({
      id: registrations.id,
      eventStatus: events.status,
      cardToken: registrations.cardToken,
      // A cancelled event's card no longer works: the device drops it like a cancelled one.
      status: sql<OwnCard["status"]>`case when ${events.status} = 'cancelled' then 'cancelled'
        else ${registrations.status}::text end`,
      title: titleIn(locale),
      titleLocale: titleLocaleIn(locale),
      startsAt: events.startsAt,
      endsAt: events.endsAt,
      timeZone: events.timezone,
      ...cardTemplateColumns,
    })
    .from(registrations)
    .innerJoin(events, eq(events.id, registrations.eventId))
    .leftJoin(standardTemplateJoin.table, standardTemplateJoin.on)
    .leftJoin(assignedTemplateJoin.table, assignedTemplateJoin.on)
    .where(eq(registrations.userId, actor.value.userId))
    .orderBy(desc(registrations.createdAt), desc(registrations.id))
    .limit(CARDS.listLimit);
  const times = await currentCheckIns(db, rows, now ?? new Date());
  return rows.map((row) => {
    const { designRevision, cardColors } = cardTemplateData(row);
    return {
      cardToken: row.cardToken,
      status: row.status,
      title: row.title,
      titleLocale: row.titleLocale,
      startsAt: row.startsAt,
      endsAt: row.endsAt,
      timeZone: row.timeZone,
      checkedInAt: times.get(row.id) ?? null,
      designRevision,
      cardColors,
    };
  });
}

/** The card page address, absolute (emails) or as a path (pages and the device). */
export function cardPath(locale: Locale, cardToken: string): string {
  return getPathname({ locale, href: { pathname: "/cards/[cardToken]", params: { cardToken } } });
}

/**
 * The `registration-card` email payload, read inside the registration transaction in
 * the registrant's language. The QR image is linked when the card shows one now.
 */
export async function getCardEmailPayload(
  tx: Transaction,
  cardToken: string,
  locale: Locale,
  now: Date,
): Promise<Extract<EmailPayload<"registration-card">, { cardUrl: string }>> {
  const card = await readCard(tx, cardToken, locale, now, false);
  if (!card) throw new Error("Card not found in its own transaction");
  const origin = publicEnv.NEXT_PUBLIC_APP_URL;
  const slug = encodeURIComponent(card.event.slug);
  return {
    eventTitle: card.event.title,
    firstName: card.firstName,
    lastName: card.lastName,
    reference: card.reference,
    organizerName: card.organizer?.name ?? null,
    organizerLogoUrl: card.organizer?.logoPublicId
      ? deliveryUrl("logo_small", card.organizer.logoPublicId)
      : null,
    startsAt: card.event.startsAt.toISOString(),
    ...("version" in card.template
      ? {
          endsAt: card.event.endsAt.toISOString(),
          design: card.template,
        }
      : {}),
    timeZone: card.event.timeZone,
    venue: card.event.venue,
    isOnline: card.event.isOnline,
    isFree: card.event.isFree,
    priceText: card.event.priceText,
    cardUrl: new URL(cardPath(locale, cardToken), origin).href,
    qrImageUrl: showsQr(card.state) ? new URL(`/api/cards/${cardToken}/qr.png`, origin).href : null,
    calendarUrl: new URL(`/api/events/${slug}/ics?locale=${locale}`, origin).href,
    coverUrl: card.event.coverPublicId ? deliveryUrl("og_image", card.event.coverPublicId) : null,
    typeName: card.event.typeName,
    cancelUrl: new URL(
      getPathname({
        locale,
        href: { pathname: "/registrations/cancel/[cardToken]", params: { cardToken } },
      }),
      origin,
    ).href,
  };
}

/**
 * The signed QR token behind `/api/cards/[cardToken]/qr.png`: only for a well-formed
 * token of a confirmed registration whose event has the QR option (and has not ended).
 */
export async function getCardQrToken(token: string, now: Date = new Date()) {
  if (!cardTokenSchema.safeParse(token).success) return null;
  const { db } = await import("@/db");
  const [row] = await db
    .select({
      id: registrations.id,
      status: registrations.status,
      qrNonce: registrations.qrNonce,
      eventId: events.id,
      eventStatus: events.status,
      qrEnabled: events.qrEnabled,
      endsAt: events.endsAt,
      timeZone: events.timezone,
    })
    .from(registrations)
    .innerJoin(events, eq(events.id, registrations.eventId))
    .where(eq(registrations.cardToken, token))
    .limit(1);
  if (!row || !showsQr(cardState({ ...row, now }))) return null;
  return signRegistrationToken({
    registrationId: row.id,
    eventId: row.eventId,
    nonce: row.qrNonce,
  });
}
