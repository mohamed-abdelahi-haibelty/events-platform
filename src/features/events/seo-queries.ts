import "server-only";
import { and, asc, eq, gte, isNull, sql } from "drizzle-orm";
import { cacheLife, cacheTag } from "next/cache";
import { events } from "@/db/schema/events";
import { organizers } from "@/db/schema/organizers";
import { cities, domains, eventTypes, type TaxonomyTable } from "@/db/schema/taxonomy";
import { eventsListTag, organizersListTag, taxonomyTag } from "@/lib/cache/tags";
import { DEFAULT_TIME_ZONE, SEO, TAXONOMY } from "@/lib/config";

/** Only indexable public rows. Aggregate landings in SQL; no per-entry list reads. */
export async function getSitemapData() {
  "use cache";
  cacheLife("hours");
  cacheTag(eventsListTag(), taxonomyTag(), organizersListTag());
  const { db } = await import("@/db");
  async function landings(
    table: TaxonomyTable,
    column: typeof events.cityId | typeof events.domainId | typeof events.eventTypeId,
    kind: "city" | "domain" | "type",
  ) {
    const rows = await db
      .select({
        slug: table.slug,
        lastModified: sql<Date>`greatest(max(${events.updatedAt}), ${table.updatedAt})`,
      })
      .from(table)
      .innerJoin(events, eq(column, table.id))
      .where(
        and(
          eq(table.isActive, true),
          isNull(table.mergedIntoId),
          eq(events.status, "published"),
          gte(events.endsAt, sql`now()`),
        ),
      )
      .groupBy(table.id)
      .orderBy(asc(table.slug))
      .limit(TAXONOMY.maxEntriesPerList);
    return rows.map((row) => ({ ...row, lastModified: new Date(row.lastModified), kind }));
  }
  const [eventRows, organizerRows, cityRows, domainRows, typeRows, month] = await Promise.all([
    db
      .select({ slug: events.slug, lastModified: events.updatedAt })
      .from(events)
      .where(eq(events.status, "published"))
      .orderBy(asc(events.id))
      .limit(SEO.maxEvents + 1),
    db
      .select({ slug: organizers.slug, lastModified: organizers.updatedAt })
      .from(organizers)
      .where(eq(organizers.status, "approved"))
      .orderBy(asc(organizers.id))
      .limit(SEO.maxOrganizers + 1),
    landings(cities, events.cityId, "city"),
    landings(domains, events.domainId, "domain"),
    landings(eventTypes, events.eventTypeId, "type"),
    db
      .select({ lastModified: sql<Date | null>`max(${events.updatedAt})` })
      .from(events)
      .where(
        and(
          eq(events.status, "published"),
          gte(events.endsAt, sql`now()`),
          sql`(${events.startsAt} at time zone ${events.timezone})::date < (date_trunc('month', now() at time zone ${DEFAULT_TIME_ZONE}) + interval '1 month')::date`,
        ),
      )
      .limit(1),
  ]);
  if (eventRows.length > SEO.maxEvents || organizerRows.length > SEO.maxOrganizers)
    throw new Error("Sitemap capacity reached: split sitemaps before adding URLs");
  return {
    events: eventRows,
    organizers: organizerRows,
    landings: [...cityRows, ...domainRows, ...typeRows],
    monthModified: month[0]?.lastModified ? new Date(month[0].lastModified) : null,
  };
}
