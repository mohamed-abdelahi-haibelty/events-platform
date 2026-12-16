import { randomBytes, randomUUID } from "node:crypto";

import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { v7 } from "uuid";

import { user } from "../../../src/db/schema/auth";
import { eventDays, events, eventTranslations } from "../../../src/db/schema/events";
import { organizers } from "../../../src/db/schema/organizers";
import { eventQuestions } from "../../../src/db/schema/questions";
import { registrations } from "../../../src/db/schema/registrations";
import { cities, domains, eventTypes } from "../../../src/db/schema/taxonomy";
import { deriveEventDays } from "../../../src/features/events/lib/days";
import { presetQuestions, QUESTION_PRESETS } from "../../../src/features/registrations/lib/presets";
import { getTestDatabaseUrl } from "../../helpers/db";

function connect() {
  if (process.env.APP_ENV === "production") throw new Error("Registration fixtures are test-only");
  return new Pool({ connectionString: getTestDatabaseUrl(), max: 1 });
}

export const ORGANIZER_NAME = "Forum des études";

/**
 * A published event of an approved organizer that takes registrations here, open now
 * (synthetic data only). `studentForum` adds the MauriSup-style preset: phone and city
 * shared, level and field of study required, programmes optional.
 */
export async function seedRegistrationEvent({
  title,
  titleAr,
  capacity = null,
  registered = 0,
  studentForum = false,
  qrEnabled = false,
  customCardEnabled = false,
  organizerName = ORGANIZER_NAME,
  organizerLogoPublicId,
  startsInDays = 20,
  startHourUtc,
}: {
  title: string;
  titleAr?: string;
  capacity?: number | null;
  registered?: number;
  studentForum?: boolean;
  qrEnabled?: boolean;
  customCardEnabled?: boolean;
  organizerName?: string;
  organizerLogoPublicId?: string;
  /** Negative for an event that is already over (a past card). */
  startsInDays?: number;
  startHourUtc?: number;
}) {
  const pool = connect();
  try {
    const db = drizzle(pool);
    const [domain] = await db.select({ id: domains.id }).from(domains).limit(1);
    const [type] = await db.select({ id: eventTypes.id }).from(eventTypes).limit(1);
    const [city] = await db.select({ id: cities.id }).from(cities).limit(1);
    if (!domain || !type || !city) throw new Error("Missing seeded taxonomy");
    const startsAt = new Date(Date.now() + startsInDays * 86_400_000);
    if (startHourUtc !== undefined) startsAt.setUTCHours(startHourUtc, 0, 0, 0);
    else {
      // A three-hour event that stays on one day in Nouakchott (UTC): seeded late in the
      // evening it would otherwise run past midnight and become a two-day event.
      const lastStart = new Date(startsAt);
      lastStart.setUTCHours(20, 59, 0, 0);
      if (startsAt > lastStart) startsAt.setTime(lastStart.getTime());
    }
    const endsAt = new Date(startsAt.getTime() + 3 * 3_600_000);
    const suffix = v7().slice(-8);
    return await db.transaction(async (tx) => {
      const [owner] = await tx
        .insert(user)
        .values({ id: randomUUID(), name: "Organisateur", email: `org-${suffix}@example.test` })
        .returning({ id: user.id });
      if (!owner) throw new Error("Owner fixture was not inserted");
      const [organizer] = await tx
        .insert(organizers)
        .values({
          ownerUserId: owner.id,
          name: organizerName,
          logoPublicId: organizerLogoPublicId ?? null,
          slug: `forum-des-etudes-${suffix}`,
          status: "approved",
          description: "Organisation fictive pour les tests d’inscription.",
        })
        .returning({ id: organizers.id });
      if (!organizer) throw new Error("Organizer fixture was not inserted");
      const [event] = await tx
        .insert(events)
        .values({
          slug: `${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${suffix}`,
          organizerId: organizer.id,
          createdBy: owner.id,
          status: "published",
          domainId: domain.id,
          eventTypeId: type.id,
          cityId: city.id,
          venueName: "Palais des congrès",
          startsAt,
          endsAt,
          capacity,
          registeredCount: registered,
          ctaMode: "register",
          qrEnabled,
          customCardEnabled,
        })
        .returning({ id: events.id, slug: events.slug });
      if (!event) throw new Error("Event fixture was not inserted");
      await tx.insert(eventTranslations).values([
        {
          eventId: event.id,
          locale: "fr",
          // Unique per run: both engines share one database and the calendar lists them all.
          title: `${title} ${suffix}`,
          summary: "Rencontre avec les établissements.",
          description: "Une journée pour choisir ses études.",
        },
        ...(titleAr
          ? [{ eventId: event.id, locale: "ar" as const, title: `${titleAr} ${suffix}` }]
          : []),
      ]);
      await tx.insert(eventDays).values(
        deriveEventDays(startsAt, endsAt, "Africa/Nouakchott").map((day) => ({
          ...day,
          eventId: event.id,
        })),
      );
      if (studentForum) {
        const preset = QUESTION_PRESETS.studentForum;
        await tx.insert(eventQuestions).values([
          ...preset.profileFields.map((profileField, position) => ({
            eventId: event.id,
            position,
            kind: "profile" as const,
            profileField,
          })),
          ...presetQuestions(preset, () => randomUUID(), false).map((question, index) => ({
            id: question.id,
            eventId: event.id,
            position: preset.profileFields.length + index,
            kind: question.kind,
            label: question.label,
            helpText: question.helpText,
            options: question.options,
            isRequired: question.isRequired,
          })),
        ]);
      }
      return event;
    });
  } finally {
    await pool.end();
  }
}

/** Fills and completes the account's profile, as a returning participant has it. */
export async function completeProfile(email: string) {
  const pool = connect();
  try {
    const db = drizzle(pool);
    const [city] = await db.select({ id: cities.id }).from(cities).limit(1);
    await db
      .update(user)
      .set({
        firstName: "Aïcha",
        lastName: "Mint Ahmed",
        name: "Aïcha Mint Ahmed",
        birthDate: "2000-01-01",
        phone: "+22222123456",
        cityId: city?.id ?? null,
        profileCompletedAt: new Date(),
      })
      .where(eq(user.email, email));
  } finally {
    await pool.end();
  }
}

/** The person's confirmed registrations for the event, as stored. */
export async function readRegistrations(email: string, eventId: string) {
  const pool = connect();
  try {
    return await drizzle(pool)
      .select({
        sharedProfile: registrations.sharedProfile,
        answers: registrations.answers,
        consentPolicyVersion: registrations.consentPolicyVersion,
      })
      .from(registrations)
      .innerJoin(user, eq(user.id, registrations.userId))
      .where(
        and(
          eq(user.email, email),
          eq(registrations.eventId, eventId),
          eq(registrations.status, "confirmed"),
        ),
      );
  } finally {
    await pool.end();
  }
}

/** Confirmed registrations of the event, all people together. */
export async function countConfirmed(eventId: string) {
  const pool = connect();
  try {
    const rows = await drizzle(pool)
      .select({ id: registrations.id })
      .from(registrations)
      .where(and(eq(registrations.eventId, eventId), eq(registrations.status, "confirmed")));
    return rows.length;
  } finally {
    await pool.end();
  }
}

/** Moves the event's registrations an hour into the past (the confirmation is over). */
export async function ageRegistrations(eventId: string) {
  const pool = connect();
  try {
    await drizzle(pool)
      .update(registrations)
      .set({ createdAt: new Date(Date.now() - 3_600_000) })
      .where(eq(registrations.eventId, eventId));
  } finally {
    await pool.end();
  }
}

/**
 * A registration written straight to the database (a fixture person, no account
 * session), for card pages opened by their link. Returns the card token.
 */
export async function insertRegistration(
  eventId: string,
  name: { first: string; last: string; phone?: string },
  status: "confirmed" | "cancelled" = "confirmed",
  /** The signed-in test account's email, to register that person instead of a new one. */
  ownerEmail?: string,
) {
  const pool = connect();
  try {
    const db = drizzle(pool);
    const [person] = ownerEmail
      ? await db.select({ id: user.id }).from(user).where(eq(user.email, ownerEmail)).limit(1)
      : await db
          .insert(user)
          .values({ id: randomUUID(), name: name.first, email: `card-${v7()}@example.test` })
          .returning({ id: user.id });
    if (!person) throw new Error("Person fixture was not inserted");
    const cardToken = randomBytes(16).toString("base64url");
    await db.insert(registrations).values({
      eventId,
      userId: person.id,
      status,
      cancelledAt: status === "cancelled" ? new Date() : null,
      sharedProfile: {
        first_name: name.first,
        last_name: name.last,
        ...(name.phone ? { phone: name.phone } : {}),
      },
      consentPolicyVersion: "fixture",
      consentedAt: new Date(),
      cardToken,
      qrNonce: randomBytes(12).toString("base64url"),
      createdBy: person.id,
    });
    return cardToken;
  } finally {
    await pool.end();
  }
}

/** Cancels a fixture registration after its offline manifest has been saved. */
export async function cancelRegistrationFixture(cardToken: string) {
  const pool = connect();
  try {
    await drizzle(pool)
      .update(registrations)
      .set({ status: "cancelled", cancelledAt: new Date() })
      .where(eq(registrations.cardToken, cardToken));
  } finally {
    await pool.end();
  }
}

/** The organizer cancelled the event (status only; registrations stay confirmed). */
export async function cancelEvent(eventId: string) {
  const pool = connect();
  try {
    await drizzle(pool).update(events).set({ status: "cancelled" }).where(eq(events.id, eventId));
  } finally {
    await pool.end();
  }
}
