import "server-only";

import {
  and,
  asc,
  count,
  desc,
  eq,
  exists,
  gt,
  ilike,
  isNull,
  ne,
  or,
  sql,
  type SQL,
} from "drizzle-orm";

import { alias } from "drizzle-orm/pg-core";

import { cardTemplateResends } from "@/db/schema/card-template-resends";
import { cardTemplateReviews } from "@/db/schema/card-template-reviews";
import { cardTemplates } from "@/db/schema/card-templates";
import { cardArtworkSubmissions } from "@/db/schema/card-artwork-submissions";
import { events, eventTranslations } from "@/db/schema/events";
import { organizers } from "@/db/schema/organizers";
import { cities, eventTypes } from "@/db/schema/taxonomy";
import { requireAdmin, requireEventAccess } from "@/lib/authz";
import { CARD_DESIGN, type Locale } from "@/lib/config";
import { keysetPage, type KeysetCursor } from "@/lib/keyset-cursor";
import { nameColumns, nameOf, titleIn } from "./queries";
import {
  TEMPLATE_STAGES,
  templateStage,
  type TemplateStage,
  type TemplateTab,
} from "./lib/template-list";

type Brief = { logoPublicId: string | null; colors: [string, string]; note: string };
import { cardDesignSchema, customDesignSchema, resolveCardTemplate } from "./lib/template";

const touchedAt =
  sql<Date>`greatest(${cardTemplates.updatedAt}, coalesce(${cardTemplateReviews.updatedAt}, ${cardTemplates.updatedAt}))`.mapWith(
    cardTemplates.updatedAt,
  );
const stageOf = sql<TemplateStage>`(case
  when ${cardTemplates.status} = 'approved' then 'approved'
  when ${cardTemplateReviews.status} = 'pending' then 'waiting'
  when ${cardTemplateReviews.status} = 'changes_requested' then 'changes'
  else 'draft' end)`;
/**
 * The list's order: designs sent back with changes first, then the latest touched. The
 * lift keeps the order in one timestamp, so the keyset cursor stays a time and an id.
 */
const sortAt = sql`(${touchedAt} + case when ${stageOf} = 'changes'
  then interval '1000 years' else interval '0' end)`;
const isoMicroseconds = (value: SQL) =>
  sql<string>`to_char(${value} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;
const usedByCount = sql<number>`(select count(*)::int from ${events}
  where ${events.cardTemplateId} = ${cardTemplates.id} and ${events.status} <> 'cancelled')`;

function templateSearch(search: string | null) {
  if (!search) return undefined;
  const pattern = `%${search.replace(/[\\%_]/g, (character) => `\\${character}`)}%`;
  return or(ilike(cardTemplates.name, pattern), ilike(organizers.name, pattern));
}

type TemplateListRead = {
  tab: TemplateTab;
  search: string | null;
  cursor: KeysetCursor | null;
  back: boolean;
};

/** One page of custom designs (keyset, both ways) with the count of each stage. */
export async function listCardTemplates(read: TemplateListRead) {
  const actor = await requireAdmin();
  if (!actor.ok) return actor;
  const { db } = await import("@/db");
  const base = and(eq(cardTemplates.kind, "custom"), templateSearch(read.search));
  const backward = read.back && read.cursor !== null;
  const position = read.cursor
    ? sql`(${sortAt}, ${cardTemplates.id}) ${sql.raw(backward ? ">" : "<")} (${read.cursor.at}::timestamptz, ${read.cursor.id}::uuid)`
    : undefined;
  const direction = backward ? asc : desc;
  const [found, stages] = await Promise.all([
    db
      .select({
        id: cardTemplates.id,
        name: cardTemplates.name,
        organizerId: cardTemplates.organizerId,
        organizerName: organizers.name,
        stage: stageOf,
        usedBy: usedByCount,
        touchedAt,
        cursorAt: isoMicroseconds(sortAt),
      })
      .from(cardTemplates)
      .leftJoin(organizers, eq(organizers.id, cardTemplates.organizerId))
      .leftJoin(cardTemplateReviews, eq(cardTemplateReviews.templateId, cardTemplates.id))
      .where(and(base, read.tab === "all" ? undefined : sql`${stageOf} = ${read.tab}`, position))
      .orderBy(direction(sortAt), direction(cardTemplates.id))
      .limit(CARD_DESIGN.pageSize + 1),
    db
      .select({ stage: stageOf, value: count() })
      .from(cardTemplates)
      .leftJoin(organizers, eq(organizers.id, cardTemplates.organizerId))
      .leftJoin(cardTemplateReviews, eq(cardTemplateReviews.templateId, cardTemplates.id))
      .where(base)
      .groupBy(stageOf),
  ]);
  const page = keysetPage(found, CARD_DESIGN.pageSize, read);
  const counts = Object.fromEntries(TEMPLATE_STAGES.map((stage) => [stage, 0])) as Record<
    TemplateTab,
    number
  >;
  for (const row of stages) counts[row.stage] = row.value;
  counts.all = TEMPLATE_STAGES.reduce((sum, stage) => sum + counts[stage], 0);
  const cursorOf = (row: (typeof found)[number] | undefined) =>
    row ? { at: row.cursorAt, id: row.id } : null;
  return {
    ok: true as const,
    value: {
      rows: page.rows,
      counts,
      previous: page.hasPrevious ? cursorOf(page.rows[0]) : null,
      next: page.hasNext ? cursorOf(page.rows.at(-1)) : null,
    },
  };
}

/**
 * The shared standard card as participants see it, whether it is the original ticket
 * (`legacy`) or an edited design, and how many upcoming events show it.
 */
export async function getStandardTemplate() {
  const actor = await requireAdmin();
  if (!actor.ok) return null;
  const { db } = await import("@/db");
  const [[row], [usage]] = await Promise.all([
    db
      .select({
        id: cardTemplates.id,
        name: cardTemplates.name,
        config: cardTemplates.config,
        updatedAt: cardTemplates.updatedAt,
      })
      .from(cardTemplates)
      .where(eq(cardTemplates.kind, "standard"))
      .limit(1),
    db
      .select({ value: count() })
      .from(events)
      .where(
        and(
          ne(events.status, "cancelled"),
          gt(events.endsAt, sql`now()`),
          or(isNull(events.cardTemplateId), eq(events.customCardEnabled, false)),
        ),
      ),
  ]);
  if (!row) return null;
  const edited = cardDesignSchema.safeParse(row.config).data;
  return {
    id: row.id,
    name: row.name,
    updatedAt: row.updatedAt,
    live: resolveCardTemplate(row.config, null),
    edited: edited?.kind === "standard" ? edited : null,
    upcomingEvents: usage?.value ?? 0,
  };
}

const reviewEvent = alias(events, "review_event");

export async function getAdminTemplate(id: string, locale: Locale) {
  const actor = await requireAdmin();
  if (!actor.ok) return null;
  const { db } = await import("@/db");
  const [row] = await db
    .select({
      id: cardTemplates.id,
      name: cardTemplates.name,
      kind: cardTemplates.kind,
      status: cardTemplates.status,
      organizerId: cardTemplates.organizerId,
      organizerName: organizers.name,
      organizerLogo: organizers.logoPublicId,
      contact: {
        name: organizers.contactName,
        phone: organizers.contactPhone,
        email: organizers.contactEmail,
      },
      config: cardTemplates.config,
      updatedAt: cardTemplates.updatedAt,
      review: {
        eventId: cardTemplateReviews.eventId,
        status: cardTemplateReviews.status,
        comment: cardTemplateReviews.comment,
        sentAt: cardTemplateReviews.createdAt,
        answeredAt: cardTemplateReviews.updatedAt,
        eventTitle: sql<string | null>`(select ${eventTranslations.title} from ${eventTranslations}
          where ${eventTranslations.eventId} = ${reviewEvent.id}
          order by case ${eventTranslations.locale} when ${locale} then 0 when 'fr' then 1 else 2 end
          limit 1)`,
        eventStartsAt: reviewEvent.startsAt,
        eventTimezone: reviewEvent.timezone,
      },
    })
    .from(cardTemplates)
    .leftJoin(organizers, eq(cardTemplates.organizerId, organizers.id))
    .leftJoin(cardTemplateReviews, eq(cardTemplateReviews.templateId, cardTemplates.id))
    .leftJoin(reviewEvent, eq(reviewEvent.id, cardTemplateReviews.eventId))
    .where(eq(cardTemplates.id, id))
    .limit(1);
  if (!row) return null;
  const design = (row.kind === "custom" ? customDesignSchema : cardDesignSchema).safeParse(
    row.config,
  ).data;
  const [submission] = await db
    .select({
      id: cardArtworkSubmissions.id,
      kind: cardArtworkSubmissions.kind,
      status: cardArtworkSubmissions.status,
      width: cardArtworkSubmissions.width,
      height: cardArtworkSubmissions.height,
      bytes: cardArtworkSubmissions.bytes,
      format: cardArtworkSubmissions.format,
      checkResult: cardArtworkSubmissions.checkResult,
      brief: cardArtworkSubmissions.brief,
      createdAt: cardArtworkSubmissions.createdAt,
    })
    .from(cardArtworkSubmissions)
    .where(eq(cardArtworkSubmissions.templateId, id))
    .orderBy(desc(cardArtworkSubmissions.createdAt))
    .limit(1);
  const { review: joined, contact, ...rest } = row;
  const review =
    joined?.status && joined.eventId && joined.sentAt && joined.answeredAt
      ? {
          ...joined,
          status: joined.status,
          eventId: joined.eventId,
          sentAt: joined.sentAt,
          answeredAt: joined.answeredAt,
        }
      : null;
  return {
    ...rest,
    review,
    contact: contact ?? { name: null, phone: null, email: null },
    config: design?.kind === row.kind ? design : null,
    stage: templateStage(row.status, row.review?.status ?? null),
    submission: submission
      ? {
          ...submission,
          check: (submission.checkResult as { warnings: string[] } | null) ?? null,
          brief: (submission.brief as Brief | null) ?? null,
        }
      : null,
  };
}
export type AdminTemplate = NonNullable<Awaited<ReturnType<typeof getAdminTemplate>>>;

/**
 * Organizers a new design can be made for: approved, with at least one live event whose
 * custom-card option is active. Listed whole (a long list is filtered on the page).
 */
export async function listTemplateOrganizers() {
  const actor = await requireAdmin();
  if (!actor.ok) return [];
  const { db } = await import("@/db");
  return db
    .select({ value: organizers.id, label: organizers.name, logoPublicId: organizers.logoPublicId })
    .from(organizers)
    .where(
      and(
        eq(organizers.status, "approved"),
        exists(
          db
            .select({ id: events.id })
            .from(events)
            .where(
              and(
                eq(events.organizerId, organizers.id),
                eq(events.customCardEnabled, true),
                ne(events.status, "cancelled"),
              ),
            ),
        ),
      ),
    )
    .orderBy(asc(organizers.name), asc(organizers.id))
    .limit(CARD_DESIGN.organizerLimit);
}

const otherTemplate = alias(cardTemplates, "event_card_template");

/**
 * The organizer's events with the custom-card option, soonest first, with what decides
 * whether a design can go on them: the design they use now and the design waiting for
 * the organizer's answer, if any. Titles in French and Arabic feed the previews.
 */
export async function listTemplateEvents(organizerId: string, locale: Locale) {
  const actor = await requireAdmin();
  if (!actor.ok) return [];
  const { db } = await import("@/db");
  const rows = await db
    .select({
      id: events.id,
      title: titleIn(locale),
      titleFr: titleIn("fr"),
      titleAr: titleIn("ar"),
      startsAt: events.startsAt,
      endsAt: events.endsAt,
      timezone: events.timezone,
      venueName: events.venueName,
      isOnline: events.isOnline,
      city: nameColumns(cities),
      templateId: events.cardTemplateId,
      templateName: otherTemplate.name,
      reviewStatus: cardTemplateReviews.status,
      reviewTemplateId: cardTemplateReviews.templateId,
    })
    .from(events)
    .leftJoin(cities, eq(cities.id, events.cityId))
    .leftJoin(otherTemplate, eq(otherTemplate.id, events.cardTemplateId))
    .leftJoin(cardTemplateReviews, eq(cardTemplateReviews.eventId, events.id))
    .where(
      and(
        eq(events.organizerId, organizerId),
        eq(events.customCardEnabled, true),
        ne(events.status, "cancelled"),
      ),
    )
    .orderBy(asc(events.startsAt), asc(events.id))
    .limit(100);
  return rows.map(({ city, ...row }) => ({
    ...row,
    cityName: nameOf(city, locale),
    cityFr: nameOf(city, "fr"),
    cityAr: nameOf(city, "ar"),
  }));
}
export type TemplateEvent = Awaited<ReturnType<typeof listTemplateEvents>>[number];

const assigned = alias(cardTemplates, "assigned_card_template");

/** The event owner's preview. No registration or participant data is queried. */
export async function getOrganizerTemplateReview(eventId: string, locale: Locale) {
  const actor = await requireEventAccess(eventId, "manage");
  if (!actor.ok || !actor.value.organizerId) return null;
  const { db } = await import("@/db");
  const [row] = await db
    .select({
      title: titleIn(locale),
      slug: events.slug,
      startsAt: events.startsAt,
      endsAt: events.endsAt,
      timeZone: events.timezone,
      venueName: events.venueName,
      isOnline: events.isOnline,
      isFree: sql<boolean>`${events.entryType} = 'free'`,
      priceText: events.priceText,
      qrEnabled: events.qrEnabled,
      organizerName: organizers.name,
      logoPublicId: organizers.logoPublicId,
      city: nameColumns(cities),
      type: nameColumns(eventTypes),
      reviewId: cardTemplateReviews.id,
      reviewStatus: cardTemplateReviews.status,
      reviewComment: cardTemplateReviews.comment,
      draftConfig: cardTemplates.config,
      assignedConfig: assigned.config,
      resendRequestedAt: cardTemplateResends.requestedAt,
    })
    .from(events)
    .innerJoin(organizers, eq(organizers.id, events.organizerId))
    .leftJoin(cities, eq(cities.id, events.cityId))
    .leftJoin(eventTypes, eq(eventTypes.id, events.eventTypeId))
    .leftJoin(cardTemplateReviews, eq(cardTemplateReviews.eventId, events.id))
    .leftJoin(cardTemplateResends, eq(cardTemplateResends.eventId, events.id))
    .leftJoin(
      cardTemplates,
      and(
        eq(cardTemplates.id, cardTemplateReviews.templateId),
        eq(cardTemplates.organizerId, events.organizerId),
        eq(cardTemplates.kind, "custom"),
      ),
    )
    .leftJoin(
      assigned,
      and(
        eq(assigned.id, events.cardTemplateId),
        eq(assigned.organizerId, events.organizerId),
        eq(assigned.kind, "custom"),
        eq(assigned.status, "approved"),
      ),
    )
    .where(
      and(
        eq(events.id, eventId),
        eq(organizers.ownerUserId, actor.value.userId),
        eq(organizers.status, "approved"),
        eq(events.customCardEnabled, true),
        ne(events.status, "cancelled"),
      ),
    )
    .limit(1);
  if (!row) return null;
  const draft = customDesignSchema.safeParse(row.draftConfig).data;
  const live = customDesignSchema.safeParse(row.assignedConfig).data;
  return {
    qrEnabled: row.qrEnabled,
    organizer: { name: row.organizerName, logoPublicId: row.logoPublicId },
    event: {
      slug: row.slug,
      title: row.title,
      typeName: nameOf(row.type, locale),
      startsAt: row.startsAt,
      endsAt: row.endsAt,
      timeZone: row.timeZone,
      venue: [row.venueName, nameOf(row.city, locale)].filter(Boolean).join(", ") || null,
      isOnline: row.isOnline,
      isFree: row.isFree,
      priceText: row.priceText,
      coverPublicId: null,
    },
    review:
      row.reviewId && row.reviewStatus && draft?.kind === "custom"
        ? { id: row.reviewId, status: row.reviewStatus, comment: row.reviewComment, config: draft }
        : null,
    assigned: live?.kind === "custom" ? live : null,
    alreadyResent: row.resendRequestedAt !== null,
  };
}
