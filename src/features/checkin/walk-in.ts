import "server-only";

import { and, eq, isNull, lt, or, sql } from "drizzle-orm";

import type { Database, Transaction } from "@/db";
import { capacityNoticeColumns, enqueueCapacityNotices } from "@/features/notifications/capacity";
import { checkIns } from "@/db/schema/checkins";
import { events } from "@/db/schema/events";
import { registrations, type SharedProfile } from "@/db/schema/registrations";
import { listQuestions } from "@/features/events/questions";
import { buildAnswerSchema } from "@/features/registrations/lib/answer-schema";
import { generateCardToken, generateQrNonce } from "@/features/registrations/lib/card-token";
import { activeQuestions } from "@/features/registrations/lib/questions";
import { writeAudit } from "@/lib/audit";
import { PRIVACY_POLICY_VERSION } from "@/lib/config";
import { AppError } from "@/lib/errors/app-error";

import { chooseCheckInDay } from "./lib/current-day";
import type { WalkInValues } from "./schemas";
import {
  listCheckInDays,
  lockEventForCheckIn,
  recordCheckIn,
  type Actor,
  type RecordedCheckIn,
} from "./service";

type Connection = Database | Transaction;

export type WalkInResult =
  | {
      ok: true;
      registrationId: string;
      checkIn: RecordedCheckIn;
      replayed: boolean;
      capacityPushQueued?: boolean;
    }
  | { ok: false; code: "NOT_EVENT_DAY" };

/** The required questions of the event, the only ones the walk-in form asks. */
export async function listWalkInQuestions(db: Connection, eventId: string) {
  return activeQuestions(await listQuestions(db, eventId)).filter(
    (question) => question.isRequired,
  );
}

/**
 * The same conditional counter update as online registration, without the online
 * window: on site the event must be published and have a place left. Zero rows = full.
 */
async function takeWalkInPlace(tx: Transaction, eventId: string) {
  const [row] = await tx
    .update(events)
    .set({ registeredCount: sql`${events.registeredCount} + 1` })
    .where(
      and(
        eq(events.id, eventId),
        eq(events.status, "published"),
        or(isNull(events.capacity), lt(events.registeredCount, events.capacity)),
      ),
    )
    .returning(capacityNoticeColumns);
  return row;
}

/**
 * Registers someone at the door and marks them present, in one transaction: lock the
 * event, check the day and the required answers, take a place with the conditional
 * counter update (full → `EVENT_FULL`, nothing written), insert a `walk_in`
 * registration without an account holding what the organizer typed, with consent
 * recorded as collected on site (policy version, time, the organizer as creator), then
 * check it in. Both the registration and the check-in are audited. Replaying the same
 * `clientUuid` returns the first result.
 */
export async function registerWalkIn(
  db: Connection,
  { input, actor, now = new Date() }: { input: WalkInValues; actor: Actor; now?: Date },
): Promise<WalkInResult> {
  return db.transaction(async (tx) => {
    const [replay] = await tx
      .select({
        id: checkIns.id,
        at: checkIns.checkedInAt,
        method: checkIns.method,
        registrationId: checkIns.registrationId,
        eventDayId: checkIns.eventDayId,
      })
      .from(checkIns)
      .where(eq(checkIns.clientUuid, input.clientUuid))
      .limit(1);
    if (replay) {
      if (replay.method !== "walk_in") throw new AppError("CONFLICT");
      return { ok: true, registrationId: replay.registrationId, checkIn: replay, replayed: true };
    }

    const event = await lockEventForCheckIn(tx, input.eventId, "no key update");
    const day = chooseCheckInDay({
      days: await listCheckInDays(tx, input.eventId),
      timeZone: event.timeZone,
      now,
      requestedDayId: input.eventDayId,
      override: input.override,
    });
    if (day.kind === "unknown_day") throw new AppError("NOT_FOUND");
    if (day.kind === "not_event_day") return { ok: false, code: "NOT_EVENT_DAY" };
    const answers = buildAnswerSchema(await listWalkInQuestions(tx, input.eventId)).safeParse(
      input.answers,
    );
    if (!answers.success) throw new AppError("VALIDATION_FAILED");
    const place = await takeWalkInPlace(tx, input.eventId);
    if (!place) throw new AppError("EVENT_FULL");

    const sharedProfile: SharedProfile = {
      first_name: input.firstName,
      last_name: input.lastName,
      ...(input.email ? { email: input.email } : {}),
      ...(input.phone ? { phone: input.phone } : {}),
    };
    const [created] = await tx
      .insert(registrations)
      .values({
        eventId: input.eventId,
        userId: null,
        source: "walk_in",
        sharedProfile,
        answers: answers.data,
        consentPolicyVersion: PRIVACY_POLICY_VERSION,
        consentedAt: now,
        cardToken: generateCardToken(),
        qrNonce: generateQrNonce(),
        createdBy: actor.userId,
      })
      .returning({ id: registrations.id });
    if (!created) throw new Error("Walk-in insert returned nothing");
    await writeAudit(tx, {
      actorId: actor.userId,
      actorRole: actor.role,
      action: "registration.walk_in",
      entityType: "registration",
      entityId: created.id,
    });

    const checked = await recordCheckIn(
      tx,
      {
        eventId: input.eventId,
        registrationId: created.id,
        eventDayId: input.eventDayId,
        override: input.override,
        method: "walk_in",
        actor,
        at: now,
        clientUuid: input.clientUuid,
        now,
      },
      event,
    );
    if (!checked.ok) throw new Error(`New walk-in could not be checked in: ${checked.code}`);
    const capacityPushQueued = await enqueueCapacityNotices(tx, place, now);
    return {
      ok: true,
      registrationId: created.id,
      checkIn: checked.checkIn,
      replayed: false,
      ...(capacityPushQueued ? { capacityPushQueued } : {}),
    };
  });
}
