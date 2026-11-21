import { afterAll, beforeEach, expect, inject, test, vi } from "vitest";

import { createTestDatabase } from "../helpers/db";
import { createEvent, createOrganizer } from "../helpers/factories";
import { cardTemplates } from "@/db/schema/card-templates";
import { DEFAULT_CARD_DESIGN } from "@/features/cards/lib/template";
import { eventClaims } from "@/db/schema/claims";
import { organizerDocuments } from "@/db/schema/organizers";
import type { CloudinaryAsset } from "@/lib/cloudinary/admin";
import { cleanOrphanedMedia } from "@/lib/cloudinary/orphans";

const database = createTestDatabase(inject("databaseName"));
beforeEach(() => database.reset());
afterAll(() => database.close());

const now = new Date("2026-11-14T03:00:00Z");
const hoursAgo = (hours: number) => new Date(now.getTime() - hours * 3_600_000).toISOString();
const asset = (public_id: string, hours: number, type = "upload"): CloudinaryAsset => ({
  public_id,
  asset_folder: public_id.split("/").slice(0, 2).join("/"),
  resource_type: "image",
  type,
  format: "jpg",
  bytes: 1000,
  created_at: hoursAgo(hours),
});

function cloud(folders: Record<string, CloudinaryAsset[][]>) {
  const remove = vi.fn(async (ids: string[]) => ids.length);
  const list = vi.fn(async (folder: string, cursor: string | undefined) => {
    const pages = folders[folder] ?? [[]];
    const index = cursor ? Number(cursor) : 0;
    return {
      resources: pages[index] ?? [],
      ...(index + 1 < pages.length ? { next_cursor: String(index + 1) } : {}),
    };
  });
  return { list, remove };
}

test("deletes only unreferenced uploads older than 48 hours, per kind and type", async () => {
  const seeded = await createEvent(database.db, { coverPublicId: "prod/event_cover/used" });
  const organizer = await createOrganizer(database.db, {
    logoPublicId: "prod/organizer_logo/used-logo",
  });
  await database.db.insert(organizerDocuments).values({
    organizerId: organizer.id,
    assetPublicId: "prod/private_document/kept",
    format: "pdf",
    uploadedBy: organizer.ownerUserId,
  });
  // A claim's evidence lives in the same private folder and is referenced by its claim.
  await database.db.insert(eventClaims).values({
    eventId: seeded.id,
    organizerId: organizer.id,
    message: "Nous produisons cette soirée.",
    evidencePublicId: "prod/private_document/claim-evidence",
    evidenceFormat: "pdf",
    submittedBy: organizer.ownerUserId,
  });
  await database.db.insert(cardTemplates).values({
    kind: "custom",
    organizerId: organizer.id,
    name: "Custom",
    config: { ...DEFAULT_CARD_DESIGN, artworkPublicId: "prod/card_artwork/kept" },
  });
  const fake = cloud({
    "prod/event_cover": [
      [
        asset("prod/event_cover/used", 100),
        asset("prod/event_cover/abandoned", 49),
        asset("prod/event_cover/fresh", 47),
        asset("prod/organizer_logo/misfiled", 100),
      ],
      [
        asset("prod/event_cover/abandoned-2", 72),
        asset("prod/event_cover/odd-type", 72, "authenticated"),
      ],
    ],
    "prod/organizer_logo": [
      [asset("prod/organizer_logo/used-logo", 90), asset("prod/organizer_logo/old", 90)],
    ],
    "prod/card_artwork": [
      [asset("prod/card_artwork/kept", 90), asset("prod/card_artwork/old", 90)],
    ],
    "prod/private_document": [
      [
        asset("prod/private_document/kept", 900, "authenticated"),
        asset("prod/private_document/claim-evidence", 900, "authenticated"),
        asset("prod/private_document/abandoned", 900, "authenticated"),
        asset("prod/private_document/public-type", 900),
      ],
    ],
  });
  const result = await cleanOrphanedMedia(now, { db: database.db, appEnv: "production", ...fake });
  expect(fake.remove.mock.calls).toEqual([
    [["prod/event_cover/abandoned"], "upload"],
    [["prod/event_cover/abandoned-2"], "upload"],
    [["prod/organizer_logo/old"], "upload"],
    [["prod/card_artwork/old"], "upload"],
    [["prod/private_document/abandoned"], "authenticated"],
  ]);
  expect(result).toEqual({ scanned: 14, deleted: 5 });
});

test("reads a bounded number of pages per folder", async () => {
  const pages = Array.from({ length: 10 }, (_, i) => [asset(`prod/event_cover/p${i}`, 100)]);
  const fake = cloud({ "prod/event_cover": pages });
  await cleanOrphanedMedia(now, { db: database.db, appEnv: "production", ...fake });
  expect(fake.list.mock.calls.filter(([folder]) => folder === "prod/event_cover")).toHaveLength(4);
});

test.each(["preview", "development", "test"] as const)(
  "never deletes outside production (%s)",
  async (appEnv) => {
    const fake = cloud({});
    expect(await cleanOrphanedMedia(now, { db: database.db, appEnv, ...fake })).toEqual({
      scanned: 0,
      deleted: 0,
      skipped: 1,
    });
    expect(fake.list).not.toHaveBeenCalled();
    expect(fake.remove).not.toHaveBeenCalled();
  },
);
