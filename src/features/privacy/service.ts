import "server-only";

import { and, eq, gt, isNull, ne, notExists, sql } from "drizzle-orm";

import type { Database, Transaction } from "@/db";
import { session, user } from "@/db/schema/auth";
import { checkIns } from "@/db/schema/checkins";
import { dataRequests } from "@/db/schema/data-requests";
import { events } from "@/db/schema/events";
import { pushSubscriptions } from "@/db/schema/notifications";
import { registrations } from "@/db/schema/registrations";
import { cancelRegistration } from "@/features/registrations/service";
import { writeAudit } from "@/lib/audit";
import { PRIVACY } from "@/lib/config";
import { enqueue } from "@/lib/email/outbox";
import { AppError } from "@/lib/errors/app-error";

import { isTombstoneEmail } from "./lib/erasure";
import { dueAtFrom, type DataRequestKind } from "./lib/requests";
import { countOwnedUpcomingEvents } from "./queries";

type Actor = { id: string; role: "user" | "admin" };
type Channel = "account" | "email" | "phone";

async function lockAccount(tx: Transaction, userId: string) {
  const [account] = await tx
    .select({ email: user.email, locale: user.locale })
    .from(user)
    .where(eq(user.id, userId))
    .limit(1)
    .for("update");
  if (!account || isTombstoneEmail(account.email)) throw new AppError("NOT_FOUND");
  return account;
}

async function insertRequest(
  tx: Transaction,
  values: {
    userId: string;
    kind: DataRequestKind;
    channel: Channel;
    details: string | null;
    manualReview?: boolean;
    actor: Actor;
    now: Date;
  },
) {
  const dueAt = dueAtFrom(values.now);
  const [created] = await tx
    .insert(dataRequests)
    .values({
      userId: values.userId,
      kind: values.kind,
      channel: values.channel,
      details: values.details,
      manualReview: values.manualReview ?? false,
      dueAt,
      createdBy: values.actor.id,
      createdAt: values.now,
    })
    .returning({ id: dataRequests.id });
  if (!created) throw new Error("Data request not stored");
  await writeAudit(tx, {
    actorId: values.actor.id,
    actorRole: values.actor.role,
    action: "data_request.created",
    entityType: "data_request",
    entityId: created.id,
    metadata: { to: "open", relatedId: values.userId },
  });
  return { id: created.id, dueAt };
}

/**
 * A correction or access request (from the account, or entered by an administrator for
 * a request received by email or phone): stored with its due date, logged, and
 * acknowledged to the person by email.
 */
export async function createDataRequest(
  db: Database,
  input: {
    userId: string;
    kind: "access" | "rectification";
    channel: Channel;
    details: string | null;
    actor: Actor;
    now?: Date;
  },
) {
  const now = input.now ?? new Date();
  return db.transaction(async (tx) => {
    const account = await lockAccount(tx, input.userId);
    const created = await insertRequest(tx, { ...input, now });
    await enqueue(
      tx,
      "data-request-received",
      account.email,
      { kind: input.kind, dueAt: created.dueAt.toISOString(), manualReview: false },
      { locale: account.locale, priority: "notice", dedupeKey: `data-request:${created.id}` },
    );
    return created;
  });
}

/** Confirmed registrations of events not over where the person was not present yet. */
async function upcomingRegistrations(tx: Transaction, userId: string, now: Date) {
  return tx
    .select({ id: registrations.id, eventId: registrations.eventId })
    .from(registrations)
    .innerJoin(events, eq(events.id, registrations.eventId))
    .where(
      and(
        eq(registrations.userId, userId),
        eq(registrations.status, "confirmed"),
        gt(events.endsAt, now),
        notExists(
          tx
            .select({ one: sql`1` })
            .from(checkIns)
            .where(and(eq(checkIns.registrationId, registrations.id), isNull(checkIns.removedAt))),
        ),
      ),
    )
    .limit(PRIVACY.exportMaxRegistrations);
}

/**
 * Cancels registrations of events not over (places released, reminders dropped) without
 * a separate notice per event. A check-in that slipped in keeps its registration.
 */
export async function cancelUpcomingRegistrations(tx: Transaction, userId: string, now: Date) {
  const cancelled: string[] = [];
  for (const registration of await upcomingRegistrations(tx, userId, now)) {
    try {
      const outcome = await cancelRegistration(tx, {
        userId,
        registrationId: registration.id,
        now,
        notify: false,
      });
      if (outcome.cancelled) cancelled.push(outcome.eventId);
    } catch (error) {
      if (!(error instanceof AppError && error.code === "INVALID_TRANSITION")) throw error;
    }
  }
  return cancelled;
}

export type DeletionRequested = {
  requestId: string;
  dueAt: Date;
  /** An organizer of the account has upcoming events: nothing happens until an admin acts. */
  manualReview: boolean;
  /** Events whose registered count changed (cache refresh). */
  cancelledEventIds: string[];
};

/**
 * The person (or an administrator for them) asks for the account's deletion. Unless an
 * organizer of the account still has events to run, the account is deactivated at once:
 * sessions revoked (sign-in is refused while the request is open), upcoming
 * registrations cancelled with places released, push devices forgotten. The erasure
 * itself runs when an administrator closes the request, or at `due_at`.
 */
export async function requestAccountDeletion(
  db: Database,
  input: { userId: string; channel: Channel; actor: Actor; now?: Date },
): Promise<DeletionRequested> {
  const now = input.now ?? new Date();
  return db.transaction(async (tx) => {
    const account = await lockAccount(tx, input.userId);
    const [pending] = await tx
      .select({ id: dataRequests.id })
      .from(dataRequests)
      .where(
        and(
          eq(dataRequests.userId, input.userId),
          eq(dataRequests.kind, "deletion"),
          ne(dataRequests.status, "closed"),
        ),
      )
      .limit(1);
    if (pending) throw new AppError("CONFLICT");
    const manualReview = (await countOwnedUpcomingEvents(tx, input.userId, now)) > 0;
    const created = await insertRequest(tx, {
      userId: input.userId,
      kind: "deletion",
      channel: input.channel,
      details: null,
      manualReview,
      actor: input.actor,
      now,
    });

    let cancelledEventIds: string[] = [];
    if (!manualReview) {
      await tx.update(user).set({ sessionsRevokedAt: now }).where(eq(user.id, input.userId));
      await tx.delete(session).where(eq(session.userId, input.userId));
      await tx
        .update(pushSubscriptions)
        .set({ revokedAt: now })
        .where(
          and(eq(pushSubscriptions.userId, input.userId), isNull(pushSubscriptions.revokedAt)),
        );
      cancelledEventIds = await cancelUpcomingRegistrations(tx, input.userId, now);
      await writeAudit(tx, {
        actorId: input.actor.id,
        actorRole: input.actor.role,
        action: "account.deactivated",
        entityType: "user",
        entityId: input.userId,
        metadata: { relatedId: created.id, count: cancelledEventIds.length },
      });
    }
    await enqueue(
      tx,
      "data-request-received",
      account.email,
      { kind: "deletion", dueAt: created.dueAt.toISOString(), manualReview },
      { locale: account.locale, priority: "notice", dedupeKey: `data-request:${created.id}` },
    );
    return { requestId: created.id, dueAt: created.dueAt, manualReview, cancelledEventIds };
  });
}
