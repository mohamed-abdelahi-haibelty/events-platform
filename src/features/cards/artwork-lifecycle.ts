import "server-only";

import { and, eq, inArray } from "drizzle-orm";

import type { Transaction } from "@/db";
import { cardArtworkSubmissions } from "@/db/schema/card-artwork-submissions";

/** Submitted or in progress: at most one per event. */
export const OPEN_SUBMISSION = ["submitted", "in_progress"] as const;

/** Sending a template for review closes the event's open submission (artwork or brief). */
export async function markSubmissionTemplateReady(
  tx: Transaction,
  eventId: string,
  templateId: string,
) {
  await tx
    .update(cardArtworkSubmissions)
    .set({ status: "template_ready", templateId })
    .where(
      and(
        eq(cardArtworkSubmissions.eventId, eventId),
        inArray(cardArtworkSubmissions.status, [...OPEN_SUBMISSION]),
      ),
    );
}

/** The custom-card option was removed: open submissions are withdrawn. */
export async function withdrawOpenSubmissions(tx: Transaction, eventId: string) {
  await tx
    .update(cardArtworkSubmissions)
    .set({ status: "withdrawn" })
    .where(
      and(
        eq(cardArtworkSubmissions.eventId, eventId),
        inArray(cardArtworkSubmissions.status, [...OPEN_SUBMISSION]),
      ),
    );
}
