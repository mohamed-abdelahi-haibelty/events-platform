import "server-only";

import { and, asc, count, desc, eq, inArray, ne, sql } from "drizzle-orm";

import { cardArtworkSubmissions } from "@/db/schema/card-artwork-submissions";
import { organizers } from "@/db/schema/organizers";
import { events } from "@/db/schema/events";
import { optionRequests } from "@/db/schema/options";
import { requireAdmin } from "@/lib/authz";
import { artworkPlateSchema } from "@/lib/cards/design";
import { CARD_ARTWORK, type Locale } from "@/lib/config";
import { keysetPage, type KeysetCursor } from "@/lib/keyset-cursor";

import { OPEN_SUBMISSION } from "./artwork-lifecycle";
import { artworkStep } from "./lib/artwork-steps";
import { titleIn } from "./queries";
import { getOrganizerTemplateReview } from "./template-queries";

type Brief = { logoPublicId: string | null; colors: [string, string]; note: string };
type Check = { errors: string[]; warnings: string[] };

/** The organizer's card page: the event preview data, the latest submission and the step. */
export async function getOrganizerCardPage(eventId: string, locale: Locale) {
  // Authorizes the owner and requires the active option (null otherwise).
  const view = await getOrganizerTemplateReview(eventId, locale);
  if (!view) return null;
  const { db } = await import("@/db");
  const [latest] = await db
    .select({
      id: cardArtworkSubmissions.id,
      kind: cardArtworkSubmissions.kind,
      status: cardArtworkSubmissions.status,
      proposedConfig: cardArtworkSubmissions.proposedConfig,
      checkResult: cardArtworkSubmissions.checkResult,
      brief: cardArtworkSubmissions.brief,
    })
    .from(cardArtworkSubmissions)
    .where(eq(cardArtworkSubmissions.eventId, eventId))
    .orderBy(desc(cardArtworkSubmissions.createdAt), desc(cardArtworkSubmissions.id))
    .limit(1);
  const submission = latest
    ? {
        id: latest.id,
        kind: latest.kind,
        status: latest.status,
        config: artworkPlateSchema.safeParse(latest.proposedConfig).data ?? null,
        check: (latest.checkResult as Check | null) ?? null,
        brief: (latest.brief as Brief | null) ?? null,
      }
    : null;
  return {
    ...view,
    submission,
    step: artworkStep({
      submission: submission?.status ?? null,
      review: view.review?.status ?? null,
      live: view.assigned !== null,
    }),
  };
}

/**
 * Admin "Requests": open submissions (waiting or in preparation), the soonest event
 * first, so the most urgent card is on top. Keyset both ways, with the total.
 */
export async function listArtworkSubmissions(
  locale: Locale,
  position: { cursor: KeysetCursor | null; back: boolean } = { cursor: null, back: false },
) {
  const actor = await requireAdmin();
  if (!actor.ok) return { rows: [], total: 0, previous: null, next: null };
  const { db } = await import("@/db");
  const open = and(
    inArray(cardArtworkSubmissions.status, [...OPEN_SUBMISSION]),
    ne(events.status, "cancelled"),
  );
  const backward = position.back && position.cursor !== null;
  const after = position.cursor
    ? sql`(${events.startsAt}, ${cardArtworkSubmissions.id}) ${sql.raw(backward ? "<" : ">")} (${position.cursor.at}::timestamptz, ${position.cursor.id}::uuid)`
    : undefined;
  const direction = backward ? desc : asc;
  const [read, [total]] = await Promise.all([
    db
      .select({
        id: cardArtworkSubmissions.id,
        eventId: cardArtworkSubmissions.eventId,
        organizerId: cardArtworkSubmissions.organizerId,
        kind: cardArtworkSubmissions.kind,
        status: cardArtworkSubmissions.status,
        artworkPublicId: cardArtworkSubmissions.artworkPublicId,
        width: cardArtworkSubmissions.width,
        height: cardArtworkSubmissions.height,
        bytes: cardArtworkSubmissions.bytes,
        format: cardArtworkSubmissions.format,
        checkResult: cardArtworkSubmissions.checkResult,
        proposedConfig: cardArtworkSubmissions.proposedConfig,
        brief: cardArtworkSubmissions.brief,
        templateId: cardArtworkSubmissions.templateId,
        createdAt: cardArtworkSubmissions.createdAt,
        eventTitle: titleIn(locale),
        startsAt: events.startsAt,
        endsAt: events.endsAt,
        timezone: events.timezone,
        eventStatus: events.status,
        organizerName: organizers.name,
        organizerLogo: organizers.logoPublicId,
        // The agency's page for the event's custom-card option.
        optionRequestId: sql<string | null>`(select ${optionRequests.id} from ${optionRequests}
          where ${optionRequests.eventId} = ${events.id} and ${optionRequests.option} = 'custom_card'
          order by ${optionRequests.createdAt} desc limit 1)`,
        cursorAt: sql<string>`to_char(${events.startsAt} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`,
      })
      .from(cardArtworkSubmissions)
      .innerJoin(events, eq(events.id, cardArtworkSubmissions.eventId))
      .innerJoin(organizers, eq(organizers.id, cardArtworkSubmissions.organizerId))
      .where(and(open, after))
      .orderBy(direction(events.startsAt), direction(cardArtworkSubmissions.id))
      .limit(CARD_ARTWORK.pageSize + 1),
    db
      .select({ value: count() })
      .from(cardArtworkSubmissions)
      .innerJoin(events, eq(events.id, cardArtworkSubmissions.eventId))
      .where(open),
  ]);
  const page = keysetPage(read, CARD_ARTWORK.pageSize, position);
  const cursorOf = (row: (typeof read)[number] | undefined) =>
    row ? { at: row.cursorAt, id: row.id } : null;
  return {
    total: total?.value ?? 0,
    previous: page.hasPrevious ? cursorOf(page.rows[0]) : null,
    next: page.hasNext ? cursorOf(page.rows.at(-1)) : null,
    rows: page.rows.map(({ checkResult, proposedConfig, brief, ...row }) => ({
      ...row,
      check: (checkResult as Check | null) ?? null,
      config: artworkPlateSchema.safeParse(proposedConfig).data ?? null,
      brief: (brief as Brief | null) ?? null,
    })),
  };
}
export type ArtworkRequest = Awaited<ReturnType<typeof listArtworkSubmissions>>["rows"][number];

/** A brief, to prefill a new design: still waiting, with its organizer and event. */
export async function getBriefForTemplate(submissionId: string, locale: Locale) {
  const actor = await requireAdmin();
  if (!actor.ok) return null;
  const { db } = await import("@/db");
  const [row] = await db
    .select({
      id: cardArtworkSubmissions.id,
      status: cardArtworkSubmissions.status,
      kind: cardArtworkSubmissions.kind,
      brief: cardArtworkSubmissions.brief,
      createdAt: cardArtworkSubmissions.createdAt,
      organizerId: cardArtworkSubmissions.organizerId,
      organizerName: organizers.name,
      eventId: events.id,
      eventTitle: titleIn(locale),
    })
    .from(cardArtworkSubmissions)
    .innerJoin(events, eq(events.id, cardArtworkSubmissions.eventId))
    .innerJoin(organizers, eq(organizers.id, cardArtworkSubmissions.organizerId))
    .where(eq(cardArtworkSubmissions.id, submissionId))
    .limit(1);
  if (!row || row.kind !== "brief" || row.status !== "submitted" || !row.brief) return null;
  return { ...row, brief: row.brief as Brief };
}
