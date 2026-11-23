import "server-only";

import { and, asc, eq, gte, inArray, isNull, lte, or, sql } from "drizzle-orm";

import { user } from "@/db/schema/auth";
import { eventStaff } from "@/db/schema/event-staff";
import { events } from "@/db/schema/events";
import { organizers } from "@/db/schema/organizers";
import { resolveToday } from "@/features/checkin/lib/current-day";
import { getCheckInCounts } from "@/features/checkin/queries";
import { listCheckInDays } from "@/features/checkin/service";
import { hasOption } from "@/features/options/lib/has-option";
import { eventTitle, getRegistrantEvent } from "@/features/registrations/registrants";
import { requireEventAccess, requireUser } from "@/lib/authz";
import type { Locale } from "@/lib/config";

const LIST_WINDOW_MS = 24 * 60 * 60 * 1000;

export async function listScanEvents(locale: Locale, limit = 30) {
  const session = await requireUser();
  if (!session.ok) return [];
  const { db } = await import("@/db");
  const now = Date.now();
  return db
    .selectDistinct({
      id: events.id,
      title: eventTitle(locale),
      startsAt: events.startsAt,
      timeZone: events.timezone,
    })
    .from(eventStaff)
    .innerJoin(events, eq(events.id, eventStaff.eventId))
    .innerJoin(organizers, eq(organizers.id, events.organizerId))
    .innerJoin(user, eq(user.id, session.value.userId))
    .where(
      and(
        isNull(eventStaff.revokedAt),
        or(
          eq(eventStaff.userId, user.id),
          and(
            isNull(eventStaff.userId),
            eq(eventStaff.email, sql`lower(${user.email})`),
            eq(user.emailVerified, true),
          ),
        ),
        eq(events.qrEnabled, true),
        eq(events.status, "published"),
        inArray(organizers.status, ["approved", "suspended"]),
        gte(events.endsAt, new Date(now - LIST_WINDOW_MS)),
        lte(events.startsAt, new Date(now + LIST_WINDOW_MS)),
      ),
    )
    .orderBy(asc(events.startsAt), asc(events.id))
    .limit(limit);
}

export async function getScanScreen(eventId: string, dayId: string | null, locale: Locale) {
  const access = await requireEventAccess(eventId, "scan");
  if (!access.ok) return null;
  const now = new Date();
  const { db } = await import("@/db");
  const [event, days] = await Promise.all([
    getRegistrantEvent(db, eventId, locale),
    listCheckInDays(db, eventId),
  ]);
  if (!event || !hasOption(event, "qr_scan") || event.status !== "published") return null;
  const today = resolveToday(days, event.timeZone, now);
  const todayDay = today.kind === "day" ? today.day : null;
  const selectedDay =
    days.find((day) => day.id === dayId) ?? (today.kind === "day" ? today.day : today.nearest);
  if (!selectedDay) return null;
  const counts = await getCheckInCounts(db, eventId, selectedDay.id);
  return {
    event,
    days,
    selectedDay,
    todayDayId: todayDay?.id,
    counts,
    accountId: access.value.userId,
    scanAgent: access.value.scanAgent,
  };
}
