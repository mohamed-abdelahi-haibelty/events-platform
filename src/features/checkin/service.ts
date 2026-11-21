import "server-only";

import { and, asc, eq, isNull } from "drizzle-orm";

import type { Database, Transaction } from "@/db";
import { checkIns } from "@/db/schema/checkins";
import { eventDays, events } from "@/db/schema/events";
import { registrations } from "@/db/schema/registrations";
import { writeAudit } from "@/lib/audit";
import { CHECKIN, EVENT_AUTHORING } from "@/lib/config";
import { AppError } from "@/lib/errors/app-error";

import { chooseCheckInDay, type CheckInDay } from "./lib/current-day";
import {
  decideCheckIn,
  DECISION_CODES,
  type CheckInMethod,
  type ExistingCheckIn,
} from "./lib/decide";

type Connection = Database | Transaction;

export type Actor = { userId: string; role: "user" | "admin" };

export type CheckInInput = {
  eventId: string;
  registrationId: string;
  eventDayId: string;
  /** The organizer picked another day than today on purpose (correcting records). */
  override: boolean;
  method: CheckInMethod;
  actor: Actor;
  /** Device time of the check-in. */
  at: Date;
  clientUuid: string;
  deviceId?: string | null;
  now?: Date;
};

export type RecordedCheckIn = ExistingCheckIn & { registrationId: string; eventDayId: string };

export type CheckInResult =
  | { ok: true; checkIn: RecordedCheckIn; replayed: boolean }
  | { ok: false; code: "QR_ALREADY_USED"; original: ExistingCheckIn }
  | { ok: false; code: "REGISTRATION_CANCELLED" | "QR_WRONG_EVENT" | "NOT_EVENT_DAY" };

const recorded = {
  id: checkIns.id,
  at: checkIns.checkedInAt,
  method: checkIns.method,
  registrationId: checkIns.registrationId,
  eventDayId: checkIns.eventDayId,
};

async function findByClientUuid(db: Connection, clientUuid: string) {
  const [row] = await db
    .select(recorded)
    .from(checkIns)
    .where(eq(checkIns.clientUuid, clientUuid))
    .limit(1);
  return row ?? null;
}

async function findLive(db: Connection, registrationId: string, eventDayId: string) {
  const [row] = await db
    .select({ id: checkIns.id, at: checkIns.checkedInAt, method: checkIns.method })
    .from(checkIns)
    .where(
      and(
        eq(checkIns.registrationId, registrationId),
        eq(checkIns.eventDayId, eventDayId),
        isNull(checkIns.removedAt),
      ),
    )
    .limit(1);
  return row ?? null;
}

/**
 * Locks the event row in share mode: check-ins of one event run side by side, while a
 * cancellation or registration (which take the row for update, in the same lock order)
 * waits for them or they wait for it. Only a published event takes check-ins.
 */
export async function lockEventForCheckIn(
  tx: Transaction,
  eventId: string,
  mode: "share" | "no key update",
) {
  const [event] = await tx
    .select({
      id: events.id,
      endsAt: events.endsAt,
      status: events.status,
      timeZone: events.timezone,
      qrEnabled: events.qrEnabled,
    })
    .from(events)
    .where(eq(events.id, eventId))
    .limit(1)
    .for(mode, { of: events });
  if (!event) throw new AppError("NOT_FOUND");
  if (event.status === "cancelled") throw new AppError("EVENT_CANCELLED");
  if (event.status !== "published") throw new AppError("NOT_FOUND");
  return event;
}

export async function listCheckInDays(db: Connection, eventId: string): Promise<CheckInDay[]> {
  return db
    .select({
      id: eventDays.id,
      dayDate: eventDays.dayDate,
      startsAt: eventDays.startsAt,
      endsAt: eventDays.endsAt,
    })
    .from(eventDays)
    .where(eq(eventDays.eventId, eventId))
    .orderBy(asc(eventDays.dayDate))
    .limit(EVENT_AUTHORING.maxDays);
}

/**
 * The check-in itself, inside the caller's transaction once the event row is locked.
 * Walk-ins call it right after creating their registration.
 */
export async function recordCheckIn(
  tx: Transaction,
  input: CheckInInput,
  event: { timeZone: string },
): Promise<CheckInResult> {
  const now = input.now ?? new Date();
  const [registration] = await tx
    .select({ eventId: registrations.eventId, status: registrations.status })
    .from(registrations)
    .where(eq(registrations.id, input.registrationId))
    .limit(1);
  const days = await listCheckInDays(tx, input.eventId);
  const day = chooseCheckInDay({
    days,
    timeZone: event.timeZone,
    now,
    requestedDayId: input.eventDayId,
    override: input.override,
  });
  if (day.kind === "unknown_day") {
    if (input.method === "qr") return { ok: false, code: "NOT_EVENT_DAY" };
    throw new AppError("NOT_FOUND");
  }
  const existing =
    registration && day.kind === "day"
      ? await findLive(tx, input.registrationId, input.eventDayId)
      : null;
  const decision = decideCheckIn({
    registration: registration ?? null,
    eventId: input.eventId,
    dayIsValid: day.kind === "day",
    existing,
  });
  if (decision.outcome === "already_used")
    return { ok: false, code: "QR_ALREADY_USED", original: decision.original };
  if (decision.outcome !== "valid") return { ok: false, code: DECISION_CODES[decision.outcome] };

  // The partial unique index decides a race between two devices: the loser inserts nothing.
  const [created] = await tx
    .insert(checkIns)
    .values({
      registrationId: input.registrationId,
      eventDayId: input.eventDayId,
      method: input.method,
      checkedInBy: input.actor.userId,
      checkedInAt: input.at,
      deviceId: input.deviceId ?? null,
      clientUuid: input.clientUuid,
    })
    .onConflictDoNothing()
    .returning(recorded);
  if (!created) {
    const replay = await findByClientUuid(tx, input.clientUuid);
    if (replay) return replayOf(replay, input);
    const winner = await findLive(tx, input.registrationId, input.eventDayId);
    if (!winner) throw new Error("Check-in conflict without a winning row");
    return { ok: false, code: "QR_ALREADY_USED", original: winner };
  }
  if (input.method !== "qr")
    await writeAudit(tx, {
      actorId: input.actor.userId,
      actorRole: input.actor.role,
      action: input.method === "manual" ? "check_in.manual" : "check_in.walk_in",
      entityType: "check_in",
      entityId: created.id,
      metadata: { relatedId: input.registrationId },
    });
  return { ok: true, checkIn: created, replayed: false };
}

function replayOf(row: RecordedCheckIn, input: CheckInInput): CheckInResult {
  // A device UUID names one attempt; reusing it for another person is a client bug.
  if (row.registrationId !== input.registrationId || row.eventDayId !== input.eventDayId)
    throw new AppError("CONFLICT");
  return { ok: true, checkIn: row, replayed: true };
}

/**
 * Records that a registrant is present on one event day, in one transaction: the event
 * row is locked in share mode, the attempt is decided (`decideCheckIn`), then the row is
 * inserted under the unique `(registration, day)` index, so concurrent attempts count
 * once and the others get `QR_ALREADY_USED` with the original check-in. Replaying the
 * same `clientUuid` returns the first result. Manual and walk-in check-ins write their
 * audit row in the same transaction.
 */
export async function checkIn(db: Connection, input: CheckInInput): Promise<CheckInResult> {
  return db.transaction(async (tx) => {
    const replay = await findByClientUuid(tx, input.clientUuid);
    if (replay) return replayOf(replay, input);
    const event = await lockEventForCheckIn(tx, input.eventId, "share");
    return recordCheckIn(tx, input, event);
  });
}

export type Removed = { removed: boolean; registrationId: string };

/**
 * Removes a mistaken check-in (organizers only): the row stays as history with who
 * removed it and when, and the audit log records it. Within `CHECKIN.undoSeconds` the
 * person who validated can undo without a reason; afterwards a reason is required.
 * Repeating it changes nothing.
 */
export async function removeCheckIn(
  db: Connection,
  {
    eventId,
    checkInId,
    actor,
    reason,
    now = new Date(),
  }: { eventId: string; checkInId: string; actor: Actor; reason: string | null; now?: Date },
): Promise<Removed> {
  return db.transaction(async (tx) => {
    await lockEventForCheckIn(tx, eventId, "share");
    const [found] = await tx
      .select({
        id: checkIns.id,
        registrationId: checkIns.registrationId,
        removedAt: checkIns.removedAt,
        checkedInBy: checkIns.checkedInBy,
        createdAt: checkIns.createdAt,
      })
      .from(checkIns)
      .innerJoin(eventDays, eq(eventDays.id, checkIns.eventDayId))
      .where(and(eq(checkIns.id, checkInId), eq(eventDays.eventId, eventId)))
      .limit(1)
      .for("update", { of: checkIns });
    if (!found) throw new AppError("NOT_FOUND");
    if (found.removedAt) return { removed: false, registrationId: found.registrationId };
    const undoUntil =
      found.createdAt.getTime() + (CHECKIN.undoSeconds + CHECKIN.undoGraceSeconds) * 1000;
    const isUndo = reason === null;
    if (isUndo && (found.checkedInBy !== actor.userId || now.getTime() > undoUntil))
      throw new AppError("VALIDATION_FAILED");

    await tx
      .update(checkIns)
      .set({ removedAt: now, removedBy: actor.userId })
      .where(eq(checkIns.id, found.id));
    await writeAudit(tx, {
      actorId: actor.userId,
      actorRole: actor.role,
      action: isUndo ? "check_in.undone" : "check_in.removed",
      entityType: "check_in",
      entityId: found.id,
      metadata: { relatedId: found.registrationId, ...(reason ? { reason } : {}) },
    });
    return { removed: true, registrationId: found.registrationId };
  });
}
