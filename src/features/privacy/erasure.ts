import "server-only";

import { and, asc, count, eq, exists, isNull, lte, ne, or, sql } from "drizzle-orm";

import type { Database, Transaction } from "@/db";
import { account, session, user, verification } from "@/db/schema/auth";
import { checkIns } from "@/db/schema/checkins";
import { dataRequests } from "@/db/schema/data-requests";
import { emailOutbox } from "@/db/schema/email";
import { eventStaff } from "@/db/schema/event-staff";
import { events } from "@/db/schema/events";
import {
  notificationPreferences,
  notifications,
  pushOutbox,
  pushSubscriptions,
} from "@/db/schema/notifications";
import { organizers } from "@/db/schema/organizers";
import { registrations } from "@/db/schema/registrations";
import { supportRequests } from "@/db/schema/support-requests";
import { userInterests } from "@/db/schema/user-interests";
import { writeAudit } from "@/lib/audit";
import { PRIVACY } from "@/lib/config";
import { AppError } from "@/lib/errors/app-error";
import { logger } from "@/lib/logger";

import { isTombstoneEmail, planAccountErasure, type ErasurePlan } from "./lib/erasure";
import { cancelUpcomingRegistrations } from "./service";

/** The data `planAccountErasure` needs, read inside the erasure's transaction. */
async function readErasureInput(tx: Transaction, userId: string, email: string, now: Date) {
  const rows = await tx
    .select({
      id: registrations.id,
      status: registrations.status,
      eventEndsAt: events.endsAt,
      sharedProfile: registrations.sharedProfile,
      checkedIn: sql<boolean>`${exists(
        tx
          .select({ one: sql`1` })
          .from(checkIns)
          .where(and(eq(checkIns.registrationId, registrations.id), isNull(checkIns.removedAt))),
      )}`,
    })
    .from(registrations)
    .innerJoin(events, eq(events.id, registrations.eventId))
    .where(eq(registrations.userId, userId))
    .orderBy(asc(registrations.createdAt), asc(registrations.id))
    .limit(PRIVACY.exportMaxRegistrations);
  const [interests] = await tx
    .select({ value: count() })
    .from(userInterests)
    .where(eq(userInterests.userId, userId));
  const owned = await tx
    .select({
      id: organizers.id,
      upcomingEvents: sql<number>`count(${events.id}) filter (where ${events.endsAt} > ${now} and ${events.status} in ('draft', 'submitted', 'published'))::int`,
    })
    .from(organizers)
    .leftJoin(events, eq(events.organizerId, organizers.id))
    .where(eq(organizers.ownerUserId, userId))
    .groupBy(organizers.id)
    .limit(20);
  return {
    userId,
    email,
    registrations: rows,
    interestCount: interests?.value ?? 0,
    ownedOrganizers: owned,
  };
}

/** Applies a plan's deletions and anonymisation to the account's rows. */
async function applyPlan(
  tx: Transaction,
  plan: ErasurePlan,
  identity: { email: string; phone: string | null; name: string },
  now: Date,
) {
  const userId = plan.user.id;
  const email = identity.email.toLowerCase();
  for (const snapshot of plan.anonymiseSnapshots)
    await tx
      .update(registrations)
      .set({ sharedProfile: snapshot.sharedProfile })
      .where(and(eq(registrations.id, snapshot.id), eq(registrations.userId, userId)));

  for (const target of plan.delete) {
    switch (target) {
      case "sessions":
        await tx.delete(session).where(eq(session.userId, userId));
        break;
      case "auth_accounts":
        await tx.delete(account).where(eq(account.userId, userId));
        break;
      case "verifications":
        // Codes are stored under "<type>-otp-<address>".
        await tx
          .delete(verification)
          .where(sql`lower(right(${verification.identifier}, ${email.length})) = ${email}`);
        break;
      case "interests":
        await tx.delete(userInterests).where(eq(userInterests.userId, userId));
        break;
      case "notifications":
        await tx.delete(pushOutbox).where(eq(pushOutbox.userId, userId));
        await tx.delete(notifications).where(eq(notifications.userId, userId));
        break;
      case "push_subscriptions":
        await tx.delete(pushSubscriptions).where(eq(pushSubscriptions.userId, userId));
        break;
      case "notification_preferences":
        await tx.delete(notificationPreferences).where(eq(notificationPreferences.userId, userId));
        break;
      case "queued_email":
        await tx.delete(emailOutbox).where(sql`lower(${emailOutbox.toAddress}) = ${email}`);
        break;
      default: {
        const unreachable: never = target;
        throw new Error(`Unknown erasure target ${String(unreachable)}`);
      }
    }
  }

  // Scan-agent invitations name the address; the grant ends with the account.
  await tx
    .update(eventStaff)
    .set({ email: plan.user.email, revokedAt: sql`coalesce(${eventStaff.revokedAt}, ${now})` })
    .where(or(eq(eventStaff.userId, userId), sql`lower(${eventStaff.email}) = ${email}`));
  // Organizers stay (their events and history), without this person's own contact details.
  const owned = eq(organizers.ownerUserId, userId);
  await tx
    .update(organizers)
    .set({ contactEmail: null })
    .where(and(owned, sql`lower(${organizers.contactEmail}) = ${email}`));
  if (identity.phone)
    await tx
      .update(organizers)
      .set({ contactPhone: null })
      .where(and(owned, eq(organizers.contactPhone, identity.phone)));
  if (identity.name.trim())
    await tx
      .update(organizers)
      .set({ contactName: null })
      .where(and(owned, eq(organizers.contactName, identity.name)));
  await tx
    .update(supportRequests)
    .set({ contactValue: plan.user.email })
    .where(
      and(
        eq(supportRequests.requesterId, userId),
        or(
          sql`lower(${supportRequests.contactValue}) = ${email}`,
          identity.phone ? eq(supportRequests.contactValue, identity.phone) : sql`false`,
        ),
      ),
    );
  await tx.update(dataRequests).set({ details: null }).where(eq(dataRequests.userId, userId));
  await tx
    .update(user)
    .set({
      name: "",
      email: plan.user.email,
      emailVerified: false,
      image: null,
      firstName: null,
      lastName: null,
      birthDate: null,
      phone: null,
      cityId: null,
      profileCompletedAt: null,
      sessionsRevokedAt: now,
    })
    .where(eq(user.id, userId));
}

export type ErasureOutcome =
  { status: "erased"; cancelledEventIds: string[] } | { status: "already_closed" };

/**
 * Erases the account of a deletion request in one transaction, then closes the request.
 * Idempotent: a closed request, or an account already erased, changes nothing more.
 * The last email goes out first, while the address still exists; it is sent directly
 * so the address is never stored in the outbox. The audit rows hold ids only.
 */
export async function executeErasure(
  db: Database,
  input: { requestId: string; actorId: string | null; note: string | null; now?: Date },
): Promise<ErasureOutcome> {
  const now = input.now ?? new Date();
  const [request] = await db
    .select({ userId: dataRequests.userId, kind: dataRequests.kind, status: dataRequests.status })
    .from(dataRequests)
    .where(eq(dataRequests.id, input.requestId))
    .limit(1);
  if (!request || request.kind !== "deletion") throw new AppError("NOT_FOUND");
  if (request.status === "closed") return { status: "already_closed" };

  const [current] = await db
    .select({ email: user.email, locale: user.locale })
    .from(user)
    .where(eq(user.id, request.userId))
    .limit(1);
  if (current && !isTombstoneEmail(current.email)) {
    const { sendNow } = await import("@/lib/email/send-now");
    const sent = await sendNow("account-deleted", current.email, {}, current.locale, { now });
    if (sent.status !== "sent")
      logger.warn("account_deleted_email_not_sent", { status: sent.status });
  }

  return db.transaction(async (tx): Promise<ErasureOutcome> => {
    const [locked] = await tx
      .select({ status: dataRequests.status })
      .from(dataRequests)
      .where(eq(dataRequests.id, input.requestId))
      .limit(1)
      .for("update");
    if (!locked || locked.status === "closed") return { status: "already_closed" };
    const [person] = await tx
      .select({ email: user.email, phone: user.phone, name: user.name })
      .from(user)
      .where(eq(user.id, request.userId))
      .limit(1)
      .for("update");
    if (!person) throw new Error("Deletion request without its account");

    const plan = planAccountErasure(
      await readErasureInput(tx, request.userId, person.email, now),
      now,
    );
    // Registrations to release are cancelled through the registration service (lock
    // order, counters, reminders); the plan's list and the service's agree by construction.
    const cancelledEventIds =
      plan.cancel.length > 0 ? await cancelUpcomingRegistrations(tx, request.userId, now) : [];
    await applyPlan(tx, plan, person, now);

    await tx
      .update(dataRequests)
      .set({
        status: "closed",
        closedAt: now,
        handledBy: input.actorId,
        resolutionNote: input.note,
      })
      .where(eq(dataRequests.id, input.requestId));
    const actorRole = input.actorId ? "admin" : "system";
    await writeAudit(tx, {
      actorId: input.actorId,
      actorRole,
      action: "data_request.closed",
      entityType: "data_request",
      entityId: input.requestId,
      metadata: { to: "closed", relatedId: request.userId },
    });
    await writeAudit(tx, {
      actorId: input.actorId,
      actorRole,
      action: "account.erased",
      entityType: "user",
      entityId: request.userId,
      metadata: { relatedId: input.requestId, count: plan.anonymiseSnapshots.length },
    });
    return { status: "erased", cancelledEventIds };
  });
}

/**
 * The daily step: deletion requests past their due date are erased automatically,
 * except those flagged for an administrator (an organizer with upcoming events).
 */
export async function eraseDueDeletions(db: Database, now: Date) {
  const due = await db
    .select({ id: dataRequests.id })
    .from(dataRequests)
    .where(
      and(
        eq(dataRequests.kind, "deletion"),
        ne(dataRequests.status, "closed"),
        eq(dataRequests.manualReview, false),
        lte(dataRequests.dueAt, now),
      ),
    )
    .orderBy(asc(dataRequests.dueAt), asc(dataRequests.id))
    .limit(PRIVACY.erasureBatchSize);
  const cancelledEventIds: string[] = [];
  let erased = 0;
  for (const request of due) {
    const outcome = await executeErasure(db, {
      requestId: request.id,
      actorId: null,
      note: null,
      now,
    });
    if (outcome.status === "erased") {
      erased += 1;
      cancelledEventIds.push(...outcome.cancelledEventIds);
    }
  }
  return { erased, cancelledEventIds };
}
