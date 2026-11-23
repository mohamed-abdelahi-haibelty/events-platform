import "server-only";

import { and, eq, gt, gte, isNull, lt, lte, or, sql } from "drizzle-orm";

import type { Database, Transaction } from "@/db";
import { capacityNoticeColumns, enqueueCapacityNotices } from "@/features/notifications/capacity";
import { isUniqueViolation } from "@/db/errors";
import { user } from "@/db/schema/auth";
import { checkIns } from "@/db/schema/checkins";
import { events } from "@/db/schema/events";
import { organizers } from "@/db/schema/organizers";
import { registrations } from "@/db/schema/registrations";
import { getCardEmailPayload } from "@/features/cards/queries";
import { getRegistrationState } from "@/features/events/lib/registration-window";
import { listQuestions } from "@/features/events/questions";
import { enqueue } from "@/lib/email/outbox";
import { dropQueuedReminders } from "@/lib/email/reminder-cleanup";
import { publicEnv } from "@/lib/env";
import { AppError } from "@/lib/errors/app-error";
import { getPathname } from "@/lib/i18n/navigation";

import { buildAnswerSchema } from "./lib/answer-schema";
import { generateCardToken, generateQrNonce } from "./lib/card-token";
import { buildConsentFieldList } from "./lib/consent-fields";
import { decideEligibility } from "./lib/eligibility";
import { hasEnded } from "./lib/my-events";
import { buildSharedProfile } from "./lib/snapshot";
import type { RegisterInput } from "./schemas";

type Connection = Database | Transaction;

const CONFIRMED_UNIQUE = "registrations_event_user_confirmed_unique";

export type Registered = {
  registrationId: string;
  /** False when the person was already registered: the existing registration is returned. */
  created: boolean;
  firstRegistration: boolean;
  /** The card link token, so the confirmation can link to the card at once. */
  cardToken: string;
};

async function findConfirmed(db: Connection, eventId: string, userId: string) {
  const [row] = await db
    .select({ id: registrations.id, cardToken: registrations.cardToken })
    .from(registrations)
    .where(
      and(
        eq(registrations.eventId, eventId),
        eq(registrations.userId, userId),
        eq(registrations.status, "confirmed"),
      ),
    )
    .limit(1);
  return row ?? null;
}

/**
 * Locks the event row for the rest of the transaction. Registrations, cancellations,
 * question edits and status changes of one event all take this lock first, so they
 * run one after the other and always in the same lock order (no deadlock).
 */
async function lockEvent(tx: Transaction, eventId: string) {
  const [event] = await tx
    .select({
      id: events.id,
      slug: events.slug,
      status: events.status,
      ctaMode: events.ctaMode,
      startsAt: events.startsAt,
      endsAt: events.endsAt,
      registrationOpensAt: events.registrationOpensAt,
      registrationClosesAt: events.registrationClosesAt,
      capacity: events.capacity,
      registeredCount: events.registeredCount,
      organizerStatus: organizers.status,
    })
    .from(events)
    .leftJoin(organizers, eq(organizers.id, events.organizerId))
    .where(eq(events.id, eventId))
    .limit(1)
    .for("no key update", { of: events });
  return event ?? null;
}

/**
 * Takes one place, atomically: state, window and capacity are checked by the same
 * statement that counts the registration (architecture: capacity-safe registration).
 */
async function takePlace(tx: Transaction, eventId: string, now: Date) {
  const at = sql`${now.toISOString()}::timestamptz`;
  const [row] = await tx
    .update(events)
    .set({ registeredCount: sql`${events.registeredCount} + 1` })
    .where(
      and(
        eq(events.id, eventId),
        eq(events.status, "published"),
        eq(events.ctaMode, "register"),
        gte(events.endsAt, at),
        sql`${at} <= coalesce(${events.registrationClosesAt}, ${events.startsAt})`,
        or(isNull(events.registrationOpensAt), lte(events.registrationOpensAt, at)),
        or(isNull(events.capacity), lt(events.registeredCount, events.capacity)),
      ),
    )
    .returning(capacityNoticeColumns);
  return row;
}

async function readProfile(tx: Transaction, userId: string) {
  const [profile] = await tx
    .select({
      email: user.email,
      locale: user.locale,
      firstName: user.firstName,
      lastName: user.lastName,
      phone: user.phone,
      cityId: user.cityId,
      birthDate: user.birthDate,
      completedAt: user.profileCompletedAt,
    })
    .from(user)
    .where(eq(user.id, userId))
    .limit(1);
  if (!profile) throw new AppError("UNAUTHENTICATED");
  return profile;
}

const sameList = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((value, index) => value === b[index]);

async function registerInTransaction(
  tx: Transaction,
  userId: string,
  input: RegisterInput,
  now: Date,
): Promise<Registered> {
  // Requests for different events can race for the same participant's first registration.
  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtextextended(${`first-registration:${userId}`}, 0))`,
  );
  const event = await lockEvent(tx, input.eventId);
  if (!event || (event.organizerStatus !== null && event.organizerStatus !== "approved"))
    throw new AppError("NOT_FOUND");
  // Under the lock: a concurrent submit of the same person has committed or not started.
  const existing = await findConfirmed(tx, event.id, userId);
  if (existing)
    return {
      registrationId: existing.id,
      created: false,
      firstRegistration: false,
      cardToken: existing.cardToken,
    };

  const profile = await readProfile(tx, userId);
  const questions = await listQuestions(tx, event.id);
  const eligibility = decideEligibility({ event, now, profile, questions });
  if (!eligibility.ok) throw new AppError(eligibility.code);
  const consentFields = buildConsentFieldList(questions);
  // The questions changed since the consent screen was shown: it must show the new list.
  if (!sameList(consentFields, input.consent.fields)) throw new AppError("CONFLICT");
  const answers = buildAnswerSchema(questions).safeParse(input.answers);
  if (!answers.success) throw new AppError("VALIDATION_FAILED");

  // Decided on the locked row, so the guard agrees; a refusal here can only be capacity.
  const place = await takePlace(tx, event.id, now);
  if (!place) throw new AppError("EVENT_FULL");
  const [earlierRegistration] = await tx
    .select({ id: registrations.id })
    .from(registrations)
    .where(eq(registrations.userId, userId))
    .limit(1);
  const [created] = await tx
    .insert(registrations)
    .values({
      eventId: event.id,
      userId,
      sharedProfile: buildSharedProfile(profile, consentFields),
      answers: answers.data,
      consentPolicyVersion: input.consent.policyVersion,
      consentedAt: now,
      cardToken: generateCardToken(),
      qrNonce: generateQrNonce(),
      createdBy: userId,
      createdAt: sql`clock_timestamp()`,
    })
    .returning({ id: registrations.id, cardToken: registrations.cardToken });
  if (!created) throw new Error("Registration insert returned nothing");

  const locale = profile.locale;
  await enqueue(
    tx,
    "registration-card",
    profile.email,
    await getCardEmailPayload(tx, created.cardToken, locale, now),
    { locale, priority: "card", dedupeKey: `card:${created.id}` },
  );
  await enqueueCapacityNotices(tx, place, now);
  return {
    registrationId: created.id,
    created: true,
    firstRegistration: !earlierRegistration,
    cardToken: created.cardToken,
  };
}

/**
 * Registers a signed-in participant, in one transaction: lock the event, return an
 * existing confirmed registration unchanged (idempotent), decide eligibility, check the
 * consent list and answers, take a place with the conditional counter update, insert
 * the registration with its consented snapshot and new tokens, and queue the card
 * email. Expected refusals throw `AppError` with their code; nothing is written then.
 * Pass a transaction to run inside it (as a savepoint).
 */
export async function registerForEvent(
  db: Connection,
  { userId, input, now = new Date() }: { userId: string; input: RegisterInput; now?: Date },
): Promise<Registered> {
  try {
    return await db.transaction((tx) => registerInTransaction(tx, userId, input, now));
  } catch (error) {
    if (!isUniqueViolation(error, CONFIRMED_UNIQUE)) throw error;
    const existing = await findConfirmed(db, input.eventId, userId);
    if (!existing) throw new AppError("ALREADY_REGISTERED", { cause: error });
    return {
      registrationId: existing.id,
      created: false,
      firstRegistration: false,
      cardToken: existing.cardToken,
    };
  }
}

export type Cancelled = {
  eventId: string;
  /** False when it was already cancelled: nothing changed (idempotent). */
  cancelled: boolean;
  /** Whether the event takes registrations right now, so the person could register again. */
  registerAgain: boolean;
  eventSlug: string;
};

/** The registration to cancel: by id (account) or by its card link token (card page). */
export type CancelTarget = { registrationId: string } | { cardToken: string };

/**
 * Cancels the participant's own registration, in one transaction: confirmed →
 * cancelled with `cancelled_at`, one place released by a guarded decrement, and the
 * `registration-cancelled` email queued, its reminders not sent yet removed. The card
 * token and QR die with the status.
 * Someone else's registration is `NOT_FOUND`, whether named by id or by card token.
 * Repeating it changes nothing; once the event has ended, or once the person has been
 * checked in on some day, it is refused (`INVALID_TRANSITION`). The event row is locked before the registration, in the same
 * order as registering.
 */
export async function cancelRegistration(
  db: Connection,
  {
    userId,
    now = new Date(),
    notify = true,
    ...target
  }: {
    userId: string;
    now?: Date;
    /** False when the account itself is being closed: its own notice says so. */
    notify?: boolean;
  } & CancelTarget,
): Promise<Cancelled> {
  return db.transaction(async (tx) => {
    const [found] = await tx
      .select({
        id: registrations.id,
        eventId: registrations.eventId,
        status: registrations.status,
        cardToken: registrations.cardToken,
        email: user.email,
        locale: user.locale,
      })
      .from(registrations)
      .innerJoin(user, eq(user.id, registrations.userId))
      .where(
        and(
          "registrationId" in target
            ? eq(registrations.id, target.registrationId)
            : eq(registrations.cardToken, target.cardToken),
          eq(registrations.userId, userId),
        ),
      )
      .limit(1);
    if (!found) throw new AppError("NOT_FOUND");

    const [event] = await tx
      .select({
        slug: events.slug,
        status: events.status,
        ctaMode: events.ctaMode,
        startsAt: events.startsAt,
        endsAt: events.endsAt,
        registrationOpensAt: events.registrationOpensAt,
        registrationClosesAt: events.registrationClosesAt,
        capacity: events.capacity,
        registeredCount: events.registeredCount,
      })
      .from(events)
      .where(eq(events.id, found.eventId))
      .limit(1)
      .for("no key update");
    if (!event) throw new Error("Registration without event");
    const result = (cancelled: boolean, registeredCount: number) => ({
      eventId: found.eventId,
      eventSlug: event.slug,
      cancelled,
      registerAgain: getRegistrationState({ ...event, registeredCount }, now) === "open",
    });
    if (found.status === "cancelled") return result(false, event.registeredCount);
    if (hasEnded(event.endsAt, now)) throw new AppError("INVALID_TRANSITION");
    // Present on a day already: attendance is kept, so the registration stays. Check-ins
    // lock the event row in share mode, so none can slip in after this read.
    const [present] = await tx
      .select({ id: checkIns.id })
      .from(checkIns)
      .where(and(eq(checkIns.registrationId, found.id), isNull(checkIns.removedAt)))
      .limit(1);
    if (present) throw new AppError("INVALID_TRANSITION");

    const [cancelled] = await tx
      .update(registrations)
      .set({ status: "cancelled", cancelledAt: now })
      .where(and(eq(registrations.id, found.id), eq(registrations.status, "confirmed")))
      .returning({ id: registrations.id });
    // A concurrent cancel committed first and released the place.
    if (!cancelled) return result(false, event.registeredCount);
    const [released] = await tx
      .update(events)
      .set({ registeredCount: sql`${events.registeredCount} - 1` })
      .where(and(eq(events.id, found.eventId), gt(events.registeredCount, 0)))
      .returning({ registeredCount: events.registeredCount });
    if (!released) throw new Error("registered_count is out of step with registrations");
    await dropQueuedReminders(tx, { registrationId: found.id });
    if (!notify) return result(true, released.registeredCount);

    const { locale } = found;
    const card = await getCardEmailPayload(tx, found.cardToken, locale, now);
    const eventPath = getPathname({
      locale,
      href: { pathname: "/events/[slug]", params: { slug: event.slug } },
    });
    await enqueue(
      tx,
      "registration-cancelled",
      found.email,
      {
        eventTitle: card.eventTitle,
        startsAt: card.startsAt,
        timeZone: card.timeZone,
        venue: card.isOnline ? null : card.venue,
        cancelledAt: now.toISOString(),
        eventUrl: new URL(eventPath, publicEnv.NEXT_PUBLIC_APP_URL).href,
      },
      { locale, priority: "notice", dedupeKey: `cancelled:${found.id}` },
    );
    return result(true, released.registeredCount);
  });
}
