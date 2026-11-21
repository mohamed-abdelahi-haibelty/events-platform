import "server-only";

import { and, desc, eq, inArray, lt, ne } from "drizzle-orm";

import { cardArtworkSubmissions } from "@/db/schema/card-artwork-submissions";
import { organizers } from "@/db/schema/organizers";
import { events } from "@/db/schema/events";
import { requireAdmin } from "@/lib/authz";
import { artworkPlateSchema } from "@/lib/cards/design";
import { CARD_ARTWORK, type Locale } from "@/lib/config";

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

/** Admin "Requests": open submissions, newest first, with their stored checks. */
export async function listArtworkSubmissions(locale: Locale, after?: string) {
  const actor = await requireAdmin();
  if (!actor.ok) return [];
  const { db } = await import("@/db");
  const rows = await db
    .select({
      id: cardArtworkSubmissions.id,
      eventId: cardArtworkSubmissions.eventId,
      kind: cardArtworkSubmissions.kind,
      status: cardArtworkSubmissions.status,
      width: cardArtworkSubmissions.width,
      height: cardArtworkSubmissions.height,
      bytes: cardArtworkSubmissions.bytes,
      format: cardArtworkSubmissions.format,
      checkResult: cardArtworkSubmissions.checkResult,
      proposedConfig: cardArtworkSubmissions.proposedConfig,
      brief: cardArtworkSubmissions.brief,
      templateId: cardArtworkSubmissions.templateId,
      eventTitle: titleIn(locale),
      organizerName: organizers.name,
    })
    .from(cardArtworkSubmissions)
    .innerJoin(events, eq(events.id, cardArtworkSubmissions.eventId))
    .innerJoin(organizers, eq(organizers.id, cardArtworkSubmissions.organizerId))
    .where(
      and(
        inArray(cardArtworkSubmissions.status, [...OPEN_SUBMISSION]),
        ne(events.status, "cancelled"),
        after ? lt(cardArtworkSubmissions.id, after) : undefined,
      ),
    )
    .orderBy(desc(cardArtworkSubmissions.id))
    .limit(CARD_ARTWORK.pageSize);
  return rows.map(({ checkResult, proposedConfig, brief, ...row }) => ({
    ...row,
    check: (checkResult as Check | null) ?? null,
    config: artworkPlateSchema.safeParse(proposedConfig).data ?? null,
    brief: (brief as Brief | null) ?? null,
  }));
}
