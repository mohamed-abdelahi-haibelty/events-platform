import "server-only";

import { and, desc, eq, exists, isNull, lt, sql } from "drizzle-orm";

import { createTranslator } from "next-intl";

import type { Database, Transaction } from "@/db";
import { user } from "@/db/schema/auth";
import { eventStaff } from "@/db/schema/event-staff";
import { events, eventTranslations } from "@/db/schema/events";
import { pushSubscriptions } from "@/db/schema/notifications";
import { hasOption } from "@/features/options/lib/has-option";
import { writeAudit } from "@/lib/audit";
import { requireEventAccess } from "@/lib/authz";
import type { Identity } from "@/lib/authz/session";
import { PUSH, type Locale } from "@/lib/config";
import { fail, ok } from "@/lib/errors/result";
import { loadMessages } from "@/lib/i18n/messages";
import { enqueueNotifications } from "@/lib/push/enqueue";
import { eventTag } from "@/lib/push/policy";

const PAGE_SIZE = 30;

async function scanOptionEvent(db: Database | Transaction, eventId: string) {
  const [event] = await db
    .select({ qrEnabled: events.qrEnabled })
    .from(events)
    .where(eq(events.id, eventId))
    .for("share");
  return event ? hasOption(event, "qr_scan") : false;
}

export async function getScanAgents(eventId: string, before: string | undefined, locale: Locale) {
  const access = await requireEventAccess(eventId, "manage");
  if (!access.ok || !access.value.organizerId) return null;
  const { db } = await import("@/db");
  if (!(await scanOptionEvent(db, eventId))) return null;
  const [title, rows] = await Promise.all([
    getTitle(db, eventId, locale),
    db
      .select({
        id: eventStaff.id,
        email: eventStaff.email,
        userId: eventStaff.userId,
        revokedAt: eventStaff.revokedAt,
        createdAt: eventStaff.createdAt,
      })
      .from(eventStaff)
      .where(and(eq(eventStaff.eventId, eventId), before ? lt(eventStaff.id, before) : undefined))
      .orderBy(desc(eventStaff.id))
      .limit(PAGE_SIZE + 1),
  ]);
  const staff = rows.slice(0, PAGE_SIZE).map(({ id, email, userId, revokedAt, createdAt }) => ({
    id,
    email,
    invitedAt: createdAt,
    status: revokedAt ? ("revoked" as const) : userId ? ("active" as const) : ("invited" as const),
  }));
  return { title, staff, next: rows.length > PAGE_SIZE ? staff.at(-1)?.id : undefined };
}

async function getTitle(db: Database | Transaction, eventId: string, locale: Locale) {
  const [localized] = await db
    .select({ title: eventTranslations.title })
    .from(eventTranslations)
    .where(eq(eventTranslations.eventId, eventId))
    .orderBy(
      sql`case ${eventTranslations.locale} when ${locale} then 0 when 'fr' then 1 when 'en' then 2 else 3 end`,
    )
    .limit(1);
  return localized?.title;
}

export async function inviteScanAgent(
  db: Database,
  {
    eventId,
    email,
    actor,
    locale,
  }: { eventId: string; email: string; actor: Identity; locale: Locale },
) {
  const { enqueue } = await import("@/lib/email/outbox");
  return db.transaction(async (tx) => {
    if (!(await scanOptionEvent(tx, eventId))) return fail("OPTION_NOT_ACTIVE");
    const [account] = await tx
      .select({
        id: user.id,
        locale: user.locale,
        hasDevice: sql<boolean>`${exists(
          tx
            .select({ id: pushSubscriptions.id })
            .from(pushSubscriptions)
            .where(and(eq(pushSubscriptions.userId, user.id), isNull(pushSubscriptions.revokedAt))),
        )}`,
      })
      .from(user)
      .where(and(eq(user.email, email), eq(user.emailVerified, true)))
      .limit(1);
    const emailLocale =
      account?.locale === "ar" || account?.locale === "fr" || account?.locale === "en"
        ? account.locale
        : locale;
    const title = await getTitle(tx, eventId, emailLocale);
    if (!title) return fail("NOT_FOUND");
    const [grant] = await tx
      .insert(eventStaff)
      .values({ eventId, email, userId: account?.id, invitedBy: actor.userId })
      .onConflictDoNothing()
      .returning({ id: eventStaff.id });
    if (!grant) return fail("CONFLICT");

    await writeAudit(tx, {
      actorId: actor.userId,
      actorRole: actor.role,
      action: "scan_agent.invited",
      entityType: "event_staff",
      entityId: grant.id,
      metadata: { relatedId: eventId },
    });
    await enqueue(
      tx,
      "scan-agent-invited",
      email,
      { eventId, eventTitle: title },
      {
        locale: emailLocale,
        dedupeKey: `scan-agent:${grant.id}`,
        priority: "notice",
      },
    );
    if (account?.hasDevice) {
      const t = createTranslator({
        locale: emailLocale,
        messages: await loadMessages(emailLocale),
        namespace: "push.scanInvite",
      });
      await enqueueNotifications(tx, [
        {
          userId: account.id,
          category: "scan_invite",
          title: t("title"),
          body: t("body", { title }),
          url: `/${emailLocale}/scan/${eventId}`,
          tag: eventTag(eventId),
          dedupeKey: `scan_invite:${grant.id}`,
          expiresAt: new Date(Date.now() + PUSH.ttlSeconds * 1000),
        },
      ]);
    }
    return ok({ id: grant.id });
  });
}

/**
 * Sends a pending invitation's email again (an agent lost it or it went to spam). Only an
 * invitation nobody has accepted yet; at most one email a minute for the same invitation.
 */
export async function resendScanAgentInvite(
  db: Database,
  {
    eventId,
    staffId,
    actor,
    locale,
    now = new Date(),
  }: { eventId: string; staffId: string; actor: Identity; locale: Locale; now?: Date },
) {
  const { enqueue } = await import("@/lib/email/outbox");
  return db.transaction(async (tx) => {
    if (!(await scanOptionEvent(tx, eventId))) return fail("OPTION_NOT_ACTIVE");
    const [grant] = await tx
      .select({ id: eventStaff.id, email: eventStaff.email })
      .from(eventStaff)
      .where(
        and(
          eq(eventStaff.id, staffId),
          eq(eventStaff.eventId, eventId),
          isNull(eventStaff.revokedAt),
          isNull(eventStaff.userId),
        ),
      )
      .limit(1);
    if (!grant) return fail("NOT_FOUND");
    const title = await getTitle(tx, eventId, locale);
    if (!title) return fail("NOT_FOUND");
    const minute = Math.floor(now.getTime() / 60_000);
    const { queued } = await enqueue(
      tx,
      "scan-agent-invited",
      grant.email,
      { eventId, eventTitle: title },
      { locale, dedupeKey: `scan-agent:${grant.id}:resend:${minute}`, priority: "notice" },
    );
    // A resend inside the same minute sends nothing, so there is nothing to record.
    if (!queued) return ok<{ queued: boolean }>({ queued: false });
    await writeAudit(tx, {
      actorId: actor.userId,
      actorRole: actor.role,
      action: "scan_agent.reinvited",
      entityType: "event_staff",
      entityId: grant.id,
      metadata: { relatedId: eventId },
    });
    return ok<{ queued: boolean }>({ queued: true });
  });
}

export async function revokeScanAgent(
  db: Database,
  { eventId, staffId, actor }: { eventId: string; staffId: string; actor: Identity },
) {
  return db.transaction(async (tx) => {
    const [grant] = await tx
      .update(eventStaff)
      .set({ revokedAt: new Date() })
      .where(
        and(
          eq(eventStaff.id, staffId),
          eq(eventStaff.eventId, eventId),
          isNull(eventStaff.revokedAt),
        ),
      )
      .returning({ id: eventStaff.id });
    if (!grant) return fail("NOT_FOUND");
    await writeAudit(tx, {
      actorId: actor.userId,
      actorRole: actor.role,
      action: "scan_agent.revoked",
      entityType: "event_staff",
      entityId: grant.id,
      metadata: { relatedId: eventId },
    });
    return ok({ revoked: true });
  });
}
