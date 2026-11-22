import "server-only";

import { and, desc, eq, lt, or, sql } from "drizzle-orm";
import { z } from "zod";

import { events, eventTranslations } from "@/db/schema/events";
import { sponsorInquiries } from "@/db/schema/sponsor-inquiries";
import { requireEventAccess } from "@/lib/authz";
import { SPONSOR_INQUIRIES, type Locale } from "@/lib/config";

/**
 * The organizer's sponsor inbox. Reads only `sponsor_inquiries` (sponsor-typed data)
 * and the event's own title: never registrations or anything about participants.
 * Events added by the platform have no organizer and so no inbox.
 */
async function authorizeInbox(eventId: string) {
  const access = await requireEventAccess(eventId, "manage");
  if (!access.ok || access.value.organizerId === null) return null;
  return access.value;
}

async function readEvent(eventId: string, locale: Locale) {
  const { db } = await import("@/db");
  const [event] = await db
    .select({
      id: events.id,
      seekingSponsors: events.seekingSponsors,
      title: eventTranslations.title,
    })
    .from(events)
    .innerJoin(eventTranslations, eq(eventTranslations.eventId, events.id))
    .where(eq(events.id, eventId))
    .orderBy(
      sql`case ${eventTranslations.locale} when ${locale} then 0 when ${events.contentLocale} then 1 else 2 end`,
    )
    .limit(1);
  return event ?? null;
}

const cursorSchema = z
  .string()
  .max(80)
  .transform((value, ctx) => {
    const [at, id] = value.split("~");
    const parsed = z.object({ at: z.iso.datetime(), id: z.uuid() }).safeParse({ at, id });
    if (!parsed.success) {
      ctx.addIssue({ code: "custom", message: "invalid cursor" });
      return z.NEVER;
    }
    return { at: new Date(parsed.data.at), id: parsed.data.id };
  });

/** One page of an event's inquiries, newest first (keyset on created_at, id). */
export async function listEventInquiries(eventId: string, locale: Locale, cursor?: string) {
  if (!(await authorizeInbox(eventId))) return null;
  const event = await readEvent(eventId, locale);
  if (!event) return null;
  const after = cursor ? cursorSchema.safeParse(cursor) : null;
  const { db } = await import("@/db");
  const rows = await db
    .select({
      id: sponsorInquiries.id,
      name: sponsorInquiries.name,
      company: sponsorInquiries.company,
      status: sponsorInquiries.status,
      createdAt: sponsorInquiries.createdAt,
    })
    .from(sponsorInquiries)
    .where(
      and(
        eq(sponsorInquiries.eventId, eventId),
        after?.success
          ? or(
              lt(sponsorInquiries.createdAt, after.data.at),
              and(
                eq(sponsorInquiries.createdAt, after.data.at),
                lt(sponsorInquiries.id, after.data.id),
              ),
            )
          : undefined,
      ),
    )
    .orderBy(desc(sponsorInquiries.createdAt), desc(sponsorInquiries.id))
    .limit(SPONSOR_INQUIRIES.pageSize + 1);
  const items = rows.slice(0, SPONSOR_INQUIRIES.pageSize);
  const last = items.at(-1);
  const nextCursor =
    rows.length > SPONSOR_INQUIRIES.pageSize && last
      ? `${last.createdAt.toISOString()}~${last.id}`
      : null;
  return { event, items, nextCursor };
}

/**
 * One inquiry of the organizer's event. Opening a new inquiry files it as read
 * (a conditional update: idempotent, and only ever new → read).
 */
export async function getEventInquiry(eventId: string, inquiryId: string, locale: Locale) {
  if (!(await authorizeInbox(eventId))) return null;
  const { db } = await import("@/db");
  const [inquiry] = await db
    .select({
      id: sponsorInquiries.id,
      name: sponsorInquiries.name,
      company: sponsorInquiries.company,
      email: sponsorInquiries.email,
      phone: sponsorInquiries.phone,
      message: sponsorInquiries.message,
      status: sponsorInquiries.status,
      createdAt: sponsorInquiries.createdAt,
    })
    .from(sponsorInquiries)
    .where(and(eq(sponsorInquiries.id, inquiryId), eq(sponsorInquiries.eventId, eventId)))
    .limit(1);
  if (!inquiry) return null;
  const event = await readEvent(eventId, locale);
  if (!event) return null;
  if (inquiry.status === "new") {
    await db
      .update(sponsorInquiries)
      .set({ status: "read" })
      .where(and(eq(sponsorInquiries.id, inquiry.id), eq(sponsorInquiries.status, "new")));
    inquiry.status = "read";
  }
  return { event, inquiry };
}

/** The overview's shortcut: how many inquiries are new, and whether there is an inbox. */
export async function getInquirySummary(eventId: string) {
  if (!(await authorizeInbox(eventId))) return null;
  const { db } = await import("@/db");
  const [[event], [counts]] = await Promise.all([
    db
      .select({ seekingSponsors: events.seekingSponsors })
      .from(events)
      .where(eq(events.id, eventId))
      .limit(1),
    db
      .select({
        total: sql<number>`count(*)::int`,
        unread: sql<number>`(count(*) filter (where ${sponsorInquiries.status} = 'new'))::int`,
      })
      .from(sponsorInquiries)
      .where(eq(sponsorInquiries.eventId, eventId)),
  ]);
  if (!event) return null;
  return {
    seekingSponsors: event.seekingSponsors,
    total: counts?.total ?? 0,
    unread: counts?.unread ?? 0,
  };
}
