import { and, inArray, ne, sql } from "drizzle-orm";

import type { Database } from "@/db";
import { cardArtworkSubmissions } from "@/db/schema/card-artwork-submissions";
import { cardTemplates } from "@/db/schema/card-templates";
import { eventClaims } from "@/db/schema/claims";
import { optionRequests } from "@/db/schema/options";
import { events } from "@/db/schema/events";
import { organizerDocuments, organizers } from "@/db/schema/organizers";

import { MEDIA } from "../config";
import type { CloudinaryAsset } from "./admin";
import { MEDIA_KIND_RULES, mediaFolder, parsePublicId, type AppEnv, type MediaKind } from "./media";

/** Where each kind's public IDs are stored. */
const REFERENCES: Partial<Record<MediaKind, (db: Database, ids: string[]) => Promise<string[]>>> = {
  event_cover: async (db, ids) =>
    (
      await db
        .select({ id: events.coverPublicId })
        .from(events)
        .where(inArray(events.coverPublicId, ids))
    ).flatMap((row) => (row.id ? [row.id] : [])),
  // Organizer logos, and the logo of a card brief that is still open or answered.
  organizer_logo: async (db, ids) => {
    const brief = sql<string>`${cardArtworkSubmissions.brief} ->> 'logoPublicId'`;
    return [
      ...(
        await db
          .select({ id: organizers.logoPublicId })
          .from(organizers)
          .where(inArray(organizers.logoPublicId, ids))
      ).flatMap((row) => (row.id ? [row.id] : [])),
      ...(
        await db
          .select({ id: brief })
          .from(cardArtworkSubmissions)
          .where(and(inArray(brief, ids), ne(cardArtworkSubmissions.status, "withdrawn")))
      ).map((row) => row.id),
    ];
  },
  // Artwork used by any card template (approved or draft) or by a submission that is
  // not withdrawn. A replaced or withdrawn file is referenced by nothing and is deleted.
  card_artwork: async (db, ids) => {
    const id = sql<string>`${cardTemplates.config} ->> 'artworkPublicId'`;
    return [
      ...(await db.select({ id }).from(cardTemplates).where(inArray(id, ids))).map((row) => row.id),
      ...(
        await db
          .select({ id: cardArtworkSubmissions.artworkPublicId })
          .from(cardArtworkSubmissions)
          .where(
            and(
              inArray(cardArtworkSubmissions.artworkPublicId, ids),
              ne(cardArtworkSubmissions.status, "withdrawn"),
            ),
          )
      ).flatMap((row) => (row.id ? [row.id] : [])),
    ];
  },
  // Organizer supporting documents, claim evidence and option invoices share the private folder.
  private_document: async (db, ids) => [
    ...(
      await db
        .select({ id: organizerDocuments.assetPublicId })
        .from(organizerDocuments)
        .where(inArray(organizerDocuments.assetPublicId, ids))
    ).map((row) => row.id),
    ...(
      await db
        .select({ id: eventClaims.evidencePublicId })
        .from(eventClaims)
        .where(inArray(eventClaims.evidencePublicId, ids))
    ).flatMap((row) => (row.id ? [row.id] : [])),
    ...(
      await db
        .select({ id: optionRequests.invoicePublicId })
        .from(optionRequests)
        .where(inArray(optionRequests.invoicePublicId, ids))
    ).flatMap((row) => (row.id ? [row.id] : [])),
  ],
};

type Deps = {
  db: Database;
  appEnv: AppEnv;
  list: (
    folder: string,
    cursor: string | undefined,
  ) => Promise<{ resources: CloudinaryAsset[]; next_cursor?: string | undefined }>;
  remove: (publicIds: string[], type: "upload" | "authenticated") => Promise<number>;
};

/**
 * Daily: deletes uploads that no row references and that are older than
 * `MEDIA.orphanAgeHours` (abandoned forms, replaced or removed images). Production
 * only: preview databases share one folder, so none of them can judge another's uploads.
 * Bounded: a fixed number of pages per folder per run.
 */
export async function cleanOrphanedMedia(now: Date, deps: Deps) {
  if (deps.appEnv !== "production") return { scanned: 0, deleted: 0, skipped: 1 };
  const cutoff = now.getTime() - MEDIA.orphanAgeHours * 3_600_000;
  let scanned = 0;
  let deleted = 0;
  for (const [kind, referenced] of Object.entries(REFERENCES) as [
    MediaKind,
    NonNullable<(typeof REFERENCES)[MediaKind]>,
  ][]) {
    const folder = mediaFolder(deps.appEnv, kind);
    const type = MEDIA_KIND_RULES[kind].delivery;
    let cursor: string | undefined;
    for (let page = 0; page < MEDIA.cleanupPagesPerFolder; page += 1) {
      const result = await deps.list(folder, cursor);
      scanned += result.resources.length;
      const old = result.resources
        .filter(
          (asset) =>
            asset.type === type &&
            parsePublicId(asset.public_id)?.kind === kind &&
            asset.public_id.startsWith(`${folder}/`) &&
            new Date(asset.created_at).getTime() < cutoff,
        )
        .map((asset) => asset.public_id);
      const kept = new Set(old.length ? await referenced(deps.db, old) : []);
      const orphans = old.filter((id) => !kept.has(id));
      for (let i = 0; i < orphans.length; i += MEDIA.deleteBatchSize)
        deleted += await deps.remove(orphans.slice(i, i + MEDIA.deleteBatchSize), type);
      cursor = result.next_cursor;
      if (!cursor) break;
    }
  }
  return { scanned, deleted };
}
