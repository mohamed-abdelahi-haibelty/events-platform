import "server-only";

import { and, desc, eq, isNull, or, type SQL, sql } from "drizzle-orm";
import { z } from "zod";

import { cardTemplates } from "@/db/schema/card-templates";
import { events, eventTranslations } from "@/db/schema/events";
import { organizers } from "@/db/schema/organizers";
import { registrations } from "@/db/schema/registrations";
import { cities, eventTypes } from "@/db/schema/taxonomy";
import { localizedName } from "@/features/taxonomy/lib/names";
import { getSession } from "@/lib/authz";
import { CARDS, type Locale } from "@/lib/config";
import { signRegistrationToken } from "@/lib/qr/sign";

import { type CardState, cardState, registrationReference, showsQr } from "./lib/card-view";
import { templateConfigOf } from "./lib/template";

/** A card link token: 128 random bits in base64url (`generateCardToken`). */
export const cardTokenSchema = z.string().regex(/^[A-Za-z0-9_-]{22}$/);

/** The event title in `locale`, else French, English, Arabic (one indexed subquery). */
function titleIn(locale: Locale): SQL<string> {
  return sql<string>`(select ${eventTranslations.title} from ${eventTranslations}
    where ${eventTranslations.eventId} = ${events.id}
    order by case ${eventTranslations.locale} when ${locale} then 0 when 'fr' then 1 when 'en' then 2 else 3 end
    limit 1)`;
}

const nameColumns = (table: typeof cities | typeof eventTypes) => ({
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
const nameOf = (entry: Names | null, locale: Locale) =>
  entry?.slug
    ? localizedName(
        { slug: entry.slug, names: { fr: entry.fr ?? "", ar: entry.ar ?? "", en: entry.en ?? "" } },
        locale,
      )
    : null;

/** Everything a card shows. Personal data limited to the registered first and last name. */
export type CardView = {
  state: CardState;
  /** The signed QR token, only in the `valid` state. */
  qrToken: string | null;
  firstName: string;
  lastName: string;
  reference: string;
  cancelledAt: Date | null;
  event: {
    slug: string;
    title: string;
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
  template: ReturnType<typeof templateConfigOf>;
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
): Promise<(CardView & { registrationId: string; ownerId: string | null }) | null> {
  if (!cardTokenSchema.safeParse(token).success) return null;
  const { db } = await import("@/db");
  const [row] = await db
    .select({
      id: registrations.id,
      userId: registrations.userId,
      status: registrations.status,
      cancelledAt: registrations.cancelledAt,
      qrNonce: registrations.qrNonce,
      firstName: sql<string>`${registrations.sharedProfile} ->> 'first_name'`,
      lastName: sql<string>`${registrations.sharedProfile} ->> 'last_name'`,
      eventId: events.id,
      slug: events.slug,
      title: titleIn(locale),
      qrEnabled: events.qrEnabled,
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
      templateConfig: cardTemplates.config,
    })
    .from(registrations)
    .innerJoin(events, eq(events.id, registrations.eventId))
    .leftJoin(
      organizers,
      and(eq(organizers.id, events.organizerId), eq(organizers.status, "approved")),
    )
    .leftJoin(cities, eq(cities.id, events.cityId))
    .leftJoin(eventTypes, eq(eventTypes.id, events.eventTypeId))
    // The event's approved custom card, else the standard one.
    .leftJoin(
      cardTemplates,
      or(
        and(eq(cardTemplates.id, events.cardTemplateId), eq(cardTemplates.status, "approved")),
        and(isNull(events.cardTemplateId), eq(cardTemplates.kind, "standard")),
      ),
    )
    .where(eq(registrations.cardToken, token))
    .limit(1);
  if (!row) return null;

  const state = cardState({
    status: row.status,
    qrEnabled: row.qrEnabled,
    endsAt: row.endsAt,
    now,
  });
  const city = nameOf(row.city, locale);
  const organizerName = row.organizerName ?? row.addedOrganizerName;
  return {
    registrationId: row.id,
    ownerId: row.userId,
    state,
    qrToken: showsQr(state)
      ? await signRegistrationToken({
          registrationId: row.id,
          eventId: row.eventId,
          nonce: row.qrNonce,
        })
      : null,
    firstName: row.firstName,
    lastName: row.lastName,
    reference: registrationReference(row.id),
    cancelledAt: row.cancelledAt,
    event: {
      slug: row.slug,
      title: row.title,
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
    template: templateConfigOf(row.templateConfig),
  };
}

/** One entry of the signed-in person's card list (also stored on the device). */
export type OwnCard = {
  cardToken: string;
  status: "confirmed" | "cancelled";
  title: string;
  startsAt: Date;
  endsAt: Date;
  timeZone: string;
};

/**
 * The signed-in person's cards, newest registration first, at most `CARDS.listLimit`.
 * Private and uncached; an anonymous request returns an empty list without a query.
 */
export async function listOwnCards(locale: Locale): Promise<OwnCard[]> {
  const actor = await getSession();
  if (!actor.ok) return [];
  const { db } = await import("@/db");
  return db
    .select({
      cardToken: registrations.cardToken,
      status: registrations.status,
      title: titleIn(locale),
      startsAt: events.startsAt,
      endsAt: events.endsAt,
      timeZone: events.timezone,
    })
    .from(registrations)
    .innerJoin(events, eq(events.id, registrations.eventId))
    .where(eq(registrations.userId, actor.value.userId))
    .orderBy(desc(registrations.createdAt), desc(registrations.id))
    .limit(CARDS.listLimit);
}
