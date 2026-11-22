import "server-only";

import { eq, inArray } from "drizzle-orm";

import { events, eventTranslations } from "@/db/schema/events";
import { LOCALES, type Locale } from "@/lib/config";

/** Event titles in `locale`, else the event's language, else any (one bounded query). */
export async function listEventTitles(eventIds: readonly string[], locale: Locale) {
  const ids = [...new Set(eventIds)];
  if (ids.length === 0) return new Map<string, string>();
  const { db } = await import("@/db");
  const rows = await db
    .select({
      eventId: eventTranslations.eventId,
      locale: eventTranslations.locale,
      title: eventTranslations.title,
      contentLocale: events.contentLocale,
    })
    .from(eventTranslations)
    .innerJoin(events, eq(events.id, eventTranslations.eventId))
    .where(inArray(eventTranslations.eventId, ids))
    .limit(ids.length * LOCALES.length);
  const rank = (row: (typeof rows)[number]) =>
    row.locale === locale ? 0 : row.locale === row.contentLocale ? 1 : 2;
  const titles = new Map<string, { title: string; rank: number }>();
  for (const row of rows) {
    const current = titles.get(row.eventId);
    if (!current || rank(row) < current.rank)
      titles.set(row.eventId, { title: row.title, rank: rank(row) });
  }
  return new Map([...titles].map(([id, entry]) => [id, entry.title]));
}
