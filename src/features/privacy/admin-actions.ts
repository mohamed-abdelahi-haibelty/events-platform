"use server";

import { randomUUID } from "node:crypto";

import { and, eq, ne, sql } from "drizzle-orm";
import { z } from "zod";

import { user } from "@/db/schema/auth";
import { dataRequests } from "@/db/schema/data-requests";
import { events, eventTranslations } from "@/db/schema/events";
import { organizers } from "@/db/schema/organizers";
import { registrations } from "@/db/schema/registrations";
import { phoneSchema } from "@/features/profile/lib/phone";
import { writeAudit } from "@/lib/audit";
import { requireAdmin } from "@/lib/authz";
import { PRIVACY } from "@/lib/config";
import { publicEnv, serverEnv } from "@/lib/env";
import { AppError } from "@/lib/errors/app-error";
import { fail, ok } from "@/lib/errors/result";
import { createSafeAction } from "@/lib/safe-action";

import { isTombstoneEmail } from "./lib/erasure";
import { canClose, canStart } from "./lib/requests";
import {
  adminDataRequestSchema,
  dataRequestCloseSchema,
  dataRequestStartSchema,
  snapshotCorrectionSchema,
  type CorrectableField,
} from "./schemas";

const adminOf = (userId: string | null) => {
  if (!userId) throw new Error("Guarded action without a user");
  return { id: userId, role: "admin" as const };
};

const loadOutbox = () =>
  Promise.all([import("@/db"), import("@/lib/email/outbox"), import("@/lib/email/kick")]);

/** After cancellations: the events' counters and reports show the released places. */
async function refreshCounts(eventIds: readonly string[]) {
  if (eventIds.length === 0) return;
  const [{ db }, { updateTag }, { eventCountTag }, { refreshReport }] = await Promise.all([
    import("@/db"),
    import("next/cache"),
    import("@/lib/cache/tags"),
    import("@/lib/cache/report-refresh"),
  ]);
  for (const eventId of new Set(eventIds)) {
    updateTag(eventCountTag(eventId));
    await refreshReport(db, eventId);
  }
}

/**
 * A request received by email or phone, entered for that person. A deletion entered
 * this way deactivates the account like the person's own request.
 */
export const createDataRequestForUserAction = createSafeAction({
  name: "privacy.adminCreate",
  schema: adminDataRequestSchema,
  guard: requireAdmin,
  async handler(input, { userId }) {
    const actor = adminOf(userId);
    const [{ db }, service, { kickOutbox }] = await Promise.all([
      import("@/db"),
      import("./service"),
      import("@/lib/email/kick"),
    ]);
    const [person] = await db
      .select({ id: user.id })
      .from(user)
      .where(sql`lower(${user.email}) = ${input.email.toLowerCase()}`)
      .limit(1);
    if (!person) return fail("NOT_FOUND");
    if (input.kind === "deletion") {
      const outcome = await service.requestAccountDeletion(db, {
        userId: person.id,
        channel: input.channel,
        actor,
      });
      kickOutbox();
      await refreshCounts(outcome.cancelledEventIds);
      return ok({ id: outcome.requestId });
    }
    if (!input.another) {
      const [open] = await db
        .select({ id: dataRequests.id })
        .from(dataRequests)
        .where(
          and(
            eq(dataRequests.userId, person.id),
            eq(dataRequests.kind, input.kind),
            ne(dataRequests.status, "closed"),
          ),
        )
        .limit(1);
      if (open) return fail("DATA_REQUEST_EXISTS");
    }
    const created = await service.createDataRequest(db, {
      userId: person.id,
      kind: input.kind,
      channel: input.channel,
      details: input.details ?? null,
      actor,
    });
    kickOutbox();
    return ok({ id: created.id });
  },
});

/** Takes a request in hand (open → in progress), logged. */
export const startDataRequestAction = createSafeAction({
  name: "privacy.start",
  schema: dataRequestStartSchema,
  guard: requireAdmin,
  async handler({ requestId }, { userId }) {
    const actor = adminOf(userId);
    const { db } = await import("@/db");
    await db.transaction(async (tx) => {
      const [current] = await tx
        .select({ status: dataRequests.status })
        .from(dataRequests)
        .where(eq(dataRequests.id, requestId))
        .limit(1)
        .for("update");
      if (!current) throw new AppError("NOT_FOUND");
      if (!canStart(current.status)) throw new AppError("INVALID_TRANSITION");
      await tx
        .update(dataRequests)
        .set({ status: "in_progress", handledBy: actor.id })
        .where(eq(dataRequests.id, requestId));
      await writeAudit(tx, {
        actorId: actor.id,
        actorRole: "admin",
        action: "data_request.started",
        entityType: "data_request",
        entityId: requestId,
        metadata: { from: current.status, to: "in_progress" },
      });
    });
    return ok(undefined);
  },
});

/**
 * Closes a request with a resolution note. A deletion runs the erasure (its own email
 * confirms it); an access or correction request tells the person by email.
 */
export const closeDataRequestAction = createSafeAction({
  name: "privacy.close",
  schema: dataRequestCloseSchema,
  guard: requireAdmin,
  async handler({ requestId, note }, { userId }) {
    const actor = adminOf(userId);
    const [{ db }, { enqueue }, { kickOutbox }] = await loadOutbox();
    const [request] = await db
      .select({ kind: dataRequests.kind, status: dataRequests.status })
      .from(dataRequests)
      .where(eq(dataRequests.id, requestId))
      .limit(1);
    if (!request) return fail("NOT_FOUND");
    if (!canClose(request.status)) return fail("INVALID_TRANSITION");
    if (request.kind === "deletion") {
      const { executeErasure } = await import("./erasure");
      const outcome = await executeErasure(db, { requestId, actorId: actor.id, note });
      if (outcome.status === "already_closed") return fail("INVALID_TRANSITION");
      await refreshCounts(outcome.cancelledEventIds);
      return ok(undefined);
    }
    await db.transaction(async (tx) => {
      const [locked] = await tx
        .select({
          status: dataRequests.status,
          kind: dataRequests.kind,
          email: user.email,
          locale: user.locale,
        })
        .from(dataRequests)
        .innerJoin(user, eq(user.id, dataRequests.userId))
        .where(eq(dataRequests.id, requestId))
        .limit(1)
        .for("update", { of: dataRequests });
      if (!locked || !canClose(locked.status)) throw new AppError("INVALID_TRANSITION");
      if (locked.kind === "deletion") throw new AppError("INVALID_TRANSITION");
      await tx
        .update(dataRequests)
        .set({ status: "closed", closedAt: new Date(), handledBy: actor.id, resolutionNote: note })
        .where(eq(dataRequests.id, requestId));
      await writeAudit(tx, {
        actorId: actor.id,
        actorRole: "admin",
        action: "data_request.closed",
        entityType: "data_request",
        entityId: requestId,
        metadata: { from: locked.status, to: "closed" },
      });
      if (!isTombstoneEmail(locked.email))
        await enqueue(
          tx,
          "data-request-closed",
          locked.email,
          { kind: locked.kind, note },
          {
            locale: locked.locale,
            priority: "notice",
            dedupeKey: `data-request-closed:${requestId}`,
          },
        );
    });
    kickOutbox();
    return ok(undefined);
  },
});

const fieldValue: Record<CorrectableField, z.ZodType<string>> = {
  first_name: z.string().trim().min(1).max(100),
  last_name: z.string().trim().min(1).max(100),
  email: z.email().max(254),
  phone: phoneSchema,
  birth_date: z.iso.date(),
};

/**
 * Corrects one field of a snapshot an organizer received, on the requesting person's
 * own registration only, while their correction request is open. Logged on the request
 * (field name, never the values), and the event's organizer is told by email.
 */
export const correctSnapshotAction = createSafeAction({
  name: "privacy.correctSnapshot",
  schema: snapshotCorrectionSchema,
  guard: requireAdmin,
  async handler(input, { userId }) {
    const actor = adminOf(userId);
    const parsed = fieldValue[input.field].safeParse(input.value);
    if (!parsed.success) return fail("VALIDATION_FAILED");
    const secret = serverEnv.BETTER_AUTH_SECRET;
    if (!secret) throw new Error("BETTER_AUTH_SECRET is not set");
    const [{ db }, { enqueue }, { kickOutbox }] = await loadOutbox();
    const { consumeRateLimit, rateLimitKey } = await import("@/lib/rate-limit");
    const allowed = await consumeRateLimit(
      db,
      rateLimitKey("snapshot-correction", actor.id, secret),
      PRIVACY.correctionsPerHour,
      3600,
    );
    if (!allowed.allowed) return fail("RATE_LIMITED");

    await db.transaction(async (tx) => {
      const [request] = await tx
        .select({
          userId: dataRequests.userId,
          kind: dataRequests.kind,
          status: dataRequests.status,
        })
        .from(dataRequests)
        .where(eq(dataRequests.id, input.requestId))
        .limit(1)
        .for("update");
      if (!request || request.kind !== "rectification") throw new AppError("NOT_FOUND");
      if (request.status === "closed") throw new AppError("INVALID_TRANSITION");
      const [registration] = await tx
        .select({
          id: registrations.id,
          eventId: registrations.eventId,
          sharedProfile: registrations.sharedProfile,
        })
        .from(registrations)
        .where(
          and(eq(registrations.id, input.registrationId), eq(registrations.userId, request.userId)),
        )
        .limit(1)
        .for("update");
      // Only a field the person shared can be corrected; nothing is added to a snapshot.
      if (!registration || !(input.field in registration.sharedProfile))
        throw new AppError("NOT_FOUND");
      await tx
        .update(registrations)
        .set({
          sharedProfile: sql`jsonb_set(${registrations.sharedProfile}, ${`{${input.field}}`}::text[], to_jsonb(${parsed.data}::text))`,
        })
        .where(eq(registrations.id, registration.id));
      await writeAudit(tx, {
        actorId: actor.id,
        actorRole: "admin",
        action: "data_request.snapshot_corrected",
        entityType: "data_request",
        entityId: input.requestId,
        metadata: { relatedId: registration.id, to: input.field },
      });

      const [recipient] = await tx
        .select({
          contactEmail: organizers.contactEmail,
          ownerEmail: user.email,
          locale: user.locale,
          contentLocale: events.contentLocale,
        })
        .from(events)
        .innerJoin(organizers, eq(organizers.id, events.organizerId))
        .innerJoin(user, eq(user.id, organizers.ownerUserId))
        .where(eq(events.id, registration.eventId))
        .limit(1);
      if (!recipient) return; // An event added by the platform has no organizer to tell.
      const titles = await tx
        .select({ locale: eventTranslations.locale, title: eventTranslations.title })
        .from(eventTranslations)
        .where(eq(eventTranslations.eventId, registration.eventId))
        .limit(3);
      const title =
        titles.find((entry) => entry.locale === recipient.locale)?.title ??
        titles.find((entry) => entry.locale === recipient.contentLocale)?.title ??
        titles[0]?.title ??
        "";
      const to = recipient.contactEmail ?? recipient.ownerEmail;
      if (!title || isTombstoneEmail(to)) return;
      await enqueue(
        tx,
        "registrant-data-corrected",
        to,
        {
          eventTitle: title,
          registrantsUrl: new URL(
            `/${recipient.locale}/organizer/events/${registration.eventId}/registrants`,
            publicEnv.NEXT_PUBLIC_APP_URL,
          ).href,
        },
        {
          locale: recipient.locale,
          priority: "notice",
          dedupeKey: `snapshot-corrected:${registration.id}:${randomUUID()}`,
        },
      );
    });
    kickOutbox();
    return ok(undefined);
  },
});
