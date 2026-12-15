"use server";

import { and, eq, isNull, or } from "drizzle-orm";
import { headers } from "next/headers";
import { z } from "zod";

import type { Transaction } from "@/db";
import { user } from "@/db/schema/auth";
import { events } from "@/db/schema/events";
import { organizers } from "@/db/schema/organizers";
import { supportRequests } from "@/db/schema/support-requests";
import { trackServer } from "@/lib/analytics/server";
import { writeAudit } from "@/lib/audit";
import { requireAdmin, requireOrganizerAccess, requireUser } from "@/lib/authz";
import { ADMIN, DEFAULT_LOCALE, LOCALES, PUSH, SUPPORT } from "@/lib/config";
import { serverEnv } from "@/lib/env";
import { fail, ok } from "@/lib/errors/result";
import { consumeRateLimit, rateLimitKey } from "@/lib/rate-limit";
import { createSafeAction } from "@/lib/safe-action";
import { phoneSchema } from "@/features/profile/lib/phone";

import { canMoveTo, type SupportKind } from "./lib/status";
import {
  supportAssignSchema,
  supportNotesSchema,
  supportRequestFormSchema,
  supportStatusChangeSchema,
  supportWithdrawSchema,
} from "./schemas";

const DAY_SECONDS = 86_400;

/** The browser schema, with a phone contact parsed by the full parser (stored as E.164). */
const createSchema = supportRequestFormSchema.transform((value, ctx) => {
  if (value.contactMethod !== "phone") return value;
  const phone = phoneSchema.safeParse(value.contactValue);
  if (!phone.success) {
    ctx.addIssue({ code: "custom", path: ["contactValue"], message: "invalidPhone" });
    return z.NEVER;
  }
  return { ...value, contactValue: phone.data };
});

const loadOutbox = () =>
  Promise.all([import("@/db"), import("@/lib/email/outbox"), import("@/lib/email/kick")]);

const actorOf = (userId: string | null) => {
  if (!userId) throw new Error("Guarded action without a user");
  return userId;
};

/**
 * An approved organizer asks the agency for help. The request stores only what the
 * organizer typed and, optionally, one of their own events; the organizer gets a
 * confirmation; administrators are notified at once (the agency promises a call within
 * 24 hours) and the request joins their daily summary.
 */
export const createSupportRequestAction = createSafeAction({
  name: "support.create",
  schema: createSchema,
  guard: ({ organizerId }) => requireOrganizerAccess(organizerId),
  async handler(input, { userId, locale }) {
    const requesterId = actorOf(userId);
    const secret = serverEnv.BETTER_AUTH_SECRET;
    if (!secret) throw new Error("BETTER_AUTH_SECRET is not set");
    const [{ db }, { enqueue }, { kickOutbox }] = await loadOutbox();
    if (input.eventId) {
      const [event] = await db
        .select({ id: events.id })
        .from(events)
        .where(and(eq(events.id, input.eventId), eq(events.organizerId, input.organizerId)))
        .limit(1);
      if (!event) return fail("FORBIDDEN");
    }
    const allowed = await consumeRateLimit(
      db,
      rateLimitKey("support-request", input.organizerId, secret),
      SUPPORT.perOrganizerPerDay,
      DAY_SECONDS,
    );
    if (!allowed.allowed) return fail("RATE_LIMITED");
    const [requester] = await db
      .select({ email: user.email })
      .from(user)
      .where(eq(user.id, requesterId))
      .limit(1);
    if (!requester) throw new Error("Requester not found");

    const id = await db.transaction(async (tx) => {
      const [created] = await tx
        .insert(supportRequests)
        .values({
          organizerId: input.organizerId,
          eventId: input.eventId,
          requesterId,
          kind: input.kind,
          message: input.message,
          contactMethod: input.contactMethod,
          contactValue: input.contactValue,
          preferredTime: input.preferredTime,
          locale,
        })
        .returning({ id: supportRequests.id });
      if (!created) throw new Error("Support request not stored");
      await writeAudit(tx, {
        actorId: requesterId,
        actorRole: "user",
        action: "support_request.created",
        entityType: "support_request",
        entityId: created.id,
        metadata: { to: "new" },
      });
      await enqueue(
        tx,
        "support-request-received",
        requester.email,
        { kind: input.kind },
        { locale, priority: "notice", dedupeKey: `support-request-received:${created.id}` },
      );
      await notifyAdmins(tx, {
        requestId: created.id,
        organizerId: input.organizerId,
        kind: input.kind,
      });
      return created.id;
    });
    kickOutbox();
    trackServer((await headers()).get("dnt"), "support_request_created", { kind: input.kind });
    return ok({ id });
  },
});

/** Tells every administrator, in the app and by push, that an organizer waits for a call. */
async function notifyAdmins(
  tx: Transaction,
  input: { requestId: string; organizerId: string; kind: SupportKind },
) {
  const [{ enqueueNotifications }, { createTranslator }, { loadMessages }] = await Promise.all([
    import("@/lib/push/enqueue"),
    import("next-intl"),
    import("@/lib/i18n/messages"),
  ]);
  const [organizer] = await tx
    .select({ name: organizers.name })
    .from(organizers)
    .where(eq(organizers.id, input.organizerId))
    .limit(1);
  const admins = await tx
    .select({ id: user.id, locale: user.locale })
    .from(user)
    .where(and(eq(user.role, "admin"), or(isNull(user.banned), eq(user.banned, false))))
    .limit(ADMIN.summaryMaxRecipients);
  for (const admin of admins) {
    const locale = LOCALES.find((entry) => entry === admin.locale) ?? DEFAULT_LOCALE;
    const messages = await loadMessages(locale);
    const t = createTranslator({ locale, messages, namespace: "push.supportRequested" });
    const tKinds = createTranslator({ locale, messages, namespace: "support.kinds" });
    const kinds: Record<SupportKind, string> = {
      communication: tKinds("communication"),
      organization: tKinds("organization"),
      sponsorship: tKinds("sponsorship"),
      other: tKinds("other"),
    };
    await enqueueNotifications(tx, [
      {
        userId: admin.id,
        category: "admin_queue",
        title: t("title", { organizer: organizer?.name ?? "" }),
        body: t("body", { kind: kinds[input.kind] }),
        url: `/${locale}/admin/support/${input.requestId}`,
        tag: `support-request-${input.requestId}`,
        dedupeKey: `support-requested:${input.requestId}:${admin.id}`,
        expiresAt: new Date(Date.now() + PUSH.ttlSeconds * 1000),
      },
    ]);
  }
}

/** The organizer withdraws their own request, until the agency has called; logged. */
export const withdrawSupportRequestAction = createSafeAction({
  name: "support.withdraw",
  schema: supportWithdrawSchema,
  guard: requireUser,
  async handler({ requestId }, { userId }) {
    const actorId = actorOf(userId);
    const { db } = await import("@/db");
    const [request] = await db
      .select({ organizerId: supportRequests.organizerId })
      .from(supportRequests)
      .where(eq(supportRequests.id, requestId))
      .limit(1);
    if (!request) return fail("NOT_FOUND");
    const access = await requireOrganizerAccess(request.organizerId);
    if (!access.ok) return fail("NOT_FOUND");
    const withdrawn = await db.transaction(async (tx) => {
      const rows = await tx
        .update(supportRequests)
        .set({ status: "closed" })
        .where(and(eq(supportRequests.id, requestId), eq(supportRequests.status, "new")))
        .returning({ id: supportRequests.id });
      if (rows.length === 0) return false;
      await writeAudit(tx, {
        actorId,
        actorRole: "user",
        action: "support_request.status_changed",
        entityType: "support_request",
        entityId: requestId,
        metadata: { from: "new", to: "closed" },
      });
      return true;
    });
    return withdrawn ? ok({ requestId }) : fail("SUPPORT_STATUS_INVALID");
  },
});

async function currentRequest(requestId: string) {
  const { db } = await import("@/db");
  const [request] = await db
    .select({
      id: supportRequests.id,
      status: supportRequests.status,
      assigneeId: supportRequests.assigneeId,
      internalNotes: supportRequests.internalNotes,
      publicNote: supportRequests.publicNote,
      followUpOn: supportRequests.followUpOn,
    })
    .from(supportRequests)
    .where(eq(supportRequests.id, requestId))
    .limit(1);
  return request ?? null;
}

/** An administrator moves a request along the pipeline (forward only); logged. */
export const changeSupportStatusAction = createSafeAction({
  name: "support.changeStatus",
  schema: supportStatusChangeSchema,
  guard: requireAdmin,
  async handler({ requestId, status }, { userId }) {
    const actorId = actorOf(userId);
    const request = await currentRequest(requestId);
    if (!request) return fail("NOT_FOUND");
    if (!canMoveTo(request.status, status)) return fail("SUPPORT_STATUS_INVALID");
    const { db } = await import("@/db");
    const moved = await db.transaction(async (tx) => {
      const rows = await tx
        .update(supportRequests)
        .set({ status })
        .where(and(eq(supportRequests.id, requestId), eq(supportRequests.status, request.status)))
        .returning({ id: supportRequests.id });
      if (rows.length === 0) return false;
      await writeAudit(tx, {
        actorId,
        actorRole: "admin",
        action: "support_request.status_changed",
        entityType: "support_request",
        entityId: requestId,
        metadata: { from: request.status, to: status },
      });
      return true;
    });
    return moved ? ok({ status }) : fail("SUPPORT_STATUS_INVALID");
  },
});

/** An administrator gives the request an owner (another administrator, or none); logged. */
export const assignSupportRequestAction = createSafeAction({
  name: "support.assign",
  schema: supportAssignSchema,
  guard: requireAdmin,
  async handler({ requestId, assigneeId }, { userId }) {
    const actorId = actorOf(userId);
    const request = await currentRequest(requestId);
    if (!request) return fail("NOT_FOUND");
    if (request.assigneeId === assigneeId) return ok({ assigneeId });
    const { db } = await import("@/db");
    if (assigneeId) {
      const [assignee] = await db
        .select({ id: user.id })
        .from(user)
        .where(
          and(
            eq(user.id, assigneeId),
            eq(user.role, "admin"),
            or(isNull(user.banned), eq(user.banned, false)),
          ),
        )
        .limit(1);
      if (!assignee) return fail("VALIDATION_FAILED");
    }
    await db.transaction(async (tx) => {
      await tx.update(supportRequests).set({ assigneeId }).where(eq(supportRequests.id, requestId));
      await writeAudit(tx, {
        actorId,
        actorRole: "admin",
        action: "support_request.assigned",
        entityType: "support_request",
        entityId: requestId,
        metadata: {
          ...(request.assigneeId ? { from: request.assigneeId } : {}),
          ...(assigneeId ? { to: assigneeId } : {}),
        },
      });
    });
    return ok({ assigneeId });
  },
});

/**
 * An administrator saves the notes. Each changed field is logged; a changed public
 * note is emailed to the organizer, who also sees it under Support.
 */
export const saveSupportNotesAction = createSafeAction({
  name: "support.saveNotes",
  schema: supportNotesSchema,
  guard: requireAdmin,
  async handler({ requestId, internalNotes, publicNote, followUpOn }, { userId }) {
    const actorId = actorOf(userId);
    const request = await currentRequest(requestId);
    if (!request) return fail("NOT_FOUND");
    const changed = {
      internal: request.internalNotes !== internalNotes,
      public: request.publicNote !== publicNote,
      followUp: request.followUpOn !== followUpOn,
    };
    if (!changed.internal && !changed.public && !changed.followUp) return ok({ emailed: false });
    const [{ db }, { enqueue }, { kickOutbox }] = await loadOutbox();
    const emailed = await db.transaction(async (tx) => {
      const now = new Date();
      await tx
        .update(supportRequests)
        .set({
          internalNotes,
          publicNote,
          followUpOn,
          ...(changed.public ? { publicNoteAt: publicNote ? now : null } : {}),
        })
        .where(eq(supportRequests.id, requestId));
      const audit = (action: string) =>
        writeAudit(tx, {
          actorId,
          actorRole: "admin",
          action,
          entityType: "support_request",
          entityId: requestId,
        });
      if (changed.internal) await audit("support_request.internal_notes_updated");
      if (changed.public) await audit("support_request.public_note_updated");
      if (changed.followUp) await audit("support_request.follow_up_set");
      if (!changed.public || !publicNote) return false;
      const [recipient] = await tx
        .select({
          kind: supportRequests.kind,
          locale: supportRequests.locale,
          requesterEmail: user.email,
          ownerUserId: organizers.ownerUserId,
        })
        .from(supportRequests)
        .innerJoin(organizers, eq(organizers.id, supportRequests.organizerId))
        .leftJoin(user, eq(user.id, supportRequests.requesterId))
        .where(eq(supportRequests.id, requestId))
        .limit(1);
      if (!recipient) return false;
      let to = recipient.requesterEmail;
      if (!to) {
        const [owner] = await tx
          .select({ email: user.email })
          .from(user)
          .where(eq(user.id, recipient.ownerUserId))
          .limit(1);
        to = owner?.email ?? null;
      }
      if (!to) return false;
      const locale = LOCALES.find((entry) => entry === recipient.locale) ?? DEFAULT_LOCALE;
      await enqueue(
        tx,
        "support-request-updated",
        to,
        { kind: recipient.kind, note: publicNote },
        {
          locale,
          priority: "notice",
          dedupeKey: `support-request-updated:${requestId}:${now.getTime()}`,
        },
      );
      return true;
    });
    if (emailed) kickOutbox();
    return ok({ emailed });
  },
});
