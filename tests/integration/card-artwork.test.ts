import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, inject, test, vi } from "vitest";

import { auditLog } from "@/db/schema/audit";
import { cardArtworkSubmissions } from "@/db/schema/card-artwork-submissions";
import { cardTemplateReviews } from "@/db/schema/card-template-reviews";
import { cardTemplates } from "@/db/schema/card-templates";
import { emailOutbox } from "@/db/schema/email";
import { events } from "@/db/schema/events";
import type { CloudinaryAsset } from "@/lib/cloudinary/admin";
import { cleanOrphanedMedia } from "@/lib/cloudinary/orphans";
import { ok } from "@/lib/errors/result";
import { createTestDatabase } from "../helpers/db";
import { createEvent, createOrganizer, createUser } from "../helpers/factories";

vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ connection: async () => undefined, after: vi.fn() }));
vi.mock("@/lib/i18n/navigation", () => ({ getPathname: () => "/" }));
const database = createTestDatabase(inject("databaseName"));
vi.mock("@/db", () => ({
  get db() {
    return database.db;
  },
}));
const db = database.db;
const service = await import("@/features/cards/artwork-service");
const { sendCardTemplateForReview, decideCardTemplate } =
  await import("@/features/cards/review-service");

beforeEach(() => database.reset());
afterAll(() => database.close());

const ARTWORK = "prod/card_artwork/organizer-art";
const metadata = { format: "png", bytes: 2_400_000, width: 1311, height: 1819 };
const verify = (file: Partial<typeof metadata> = {}) =>
  vi.fn(async (_kind: string, publicId: string) => ok({ publicId, ...metadata, ...file }));

const artwork = (eventId: string, overrides: Record<string, unknown> = {}) =>
  ({
    kind: "artwork",
    eventId,
    artworkPublicId: ARTWORK,
    plate: { style: "white" },
    fields: { dateTime: true },
    qrSizeMm: 37,
    confirmations: { plate: true, noCodes: true, rights: true },
    ...overrides,
  }) as const;

async function fixture(customCardEnabled = true) {
  const owner = await createUser(db, { locale: "fr" });
  const admin = await createUser(db, { role: "admin", locale: "fr" });
  const organizer = await createOrganizer(db, { ownerUserId: owner.id });
  const event = await createEvent(
    db,
    { organizerId: organizer.id, createdBy: owner.id, status: "published", customCardEnabled },
    { translations: [{ locale: "fr", title: "English Night" }] },
  );
  return { owner, admin, organizer, event };
}

async function submissions() {
  return db
    .select({
      status: cardArtworkSubmissions.status,
      artworkPublicId: cardArtworkSubmissions.artworkPublicId,
      templateId: cardArtworkSubmissions.templateId,
      proposedConfig: cardArtworkSubmissions.proposedConfig,
      checkResult: cardArtworkSubmissions.checkResult,
    })
    .from(cardArtworkSubmissions);
}

describe("submitting card artwork", () => {
  test("only the event's organizer, only while custom_card is active", async () => {
    const { owner, event } = await fixture(false);
    const stranger = await createUser(db);
    await expect(
      service.submitCardArtwork(db, artwork(event.id), owner.id, { verify: verify() }),
    ).rejects.toMatchObject({ code: "INVALID_TRANSITION" });
    await db.update(events).set({ customCardEnabled: true }).where(eq(events.id, event.id));
    await expect(
      service.submitCardArtwork(db, artwork(event.id), stranger.id, { verify: verify() }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(await submissions()).toHaveLength(0);

    const result = await service.submitCardArtwork(db, artwork(event.id), owner.id, {
      verify: verify(),
    });
    expect(result.emailed).toBe(true);
    const [row] = await submissions();
    expect(row).toMatchObject({
      status: "submitted",
      artworkPublicId: ARTWORK,
      checkResult: { errors: [], warnings: [] },
      proposedConfig: {
        version: 2,
        layout: "artwork_plate",
        orientation: "portrait",
        showAgencyLogo: false,
        artworkPublicId: ARTWORK,
        qrSizeMm: 37,
      },
    });
    const emails = await db.select().from(emailOutbox);
    expect(emails.map((email) => email.template)).toEqual(["card-artwork-submitted"]);
    expect(
      (await db.select({ action: auditLog.action }).from(auditLog)).map((r) => r.action),
    ).toContain("card_artwork.submitted");
  });

  test.each([
    [{ width: 1080, height: 1350 }, "VALIDATION_FAILED"],
    [{ bytes: 6 * 1024 * 1024 }, "FILE_TOO_LARGE"],
    [{ format: "gif" }, "FILE_TYPE_NOT_ALLOWED"],
  ])(
    "the server re-checks Cloudinary metadata and refuses %j even if the client passed it",
    async (file, code) => {
      const { owner, event } = await fixture();
      await expect(
        service.submitCardArtwork(db, artwork(event.id), owner.id, { verify: verify(file) }),
      ).rejects.toMatchObject({ code });
      expect(await submissions()).toHaveLength(0);
    },
  );

  test("the no-bleed size is accepted with a warning; landscape is read from the file", async () => {
    const { owner, event } = await fixture();
    await service.submitCardArtwork(db, artwork(event.id), owner.id, {
      verify: verify({ width: 1748, height: 1240 }),
    });
    const [row] = await submissions();
    expect(row?.checkResult).toEqual({ errors: [], warnings: ["no_bleed"] });
    expect(row?.proposedConfig).toMatchObject({ orientation: "landscape" });
  });

  test("an accent plate under 4.5:1 is refused", async () => {
    const { owner, event } = await fixture();
    await expect(
      service.submitCardArtwork(
        db,
        artwork(event.id, { plate: { style: "accent", accent: "0F766E" } }),
        owner.id,
        { verify: verify() },
      ),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
  });

  test("replace while submitted (one open submission, one admin email); then withdraw", async () => {
    const { owner, event } = await fixture();
    await service.submitCardArtwork(db, artwork(event.id), owner.id, { verify: verify() });
    await service.submitCardArtwork(
      db,
      artwork(event.id, { artworkPublicId: "prod/card_artwork/second" }),
      owner.id,
      { verify: verify() },
    );
    const rows = await submissions();
    expect(rows).toHaveLength(1);
    expect(rows[0]?.artworkPublicId).toBe("prod/card_artwork/second");
    expect(await db.select().from(emailOutbox)).toHaveLength(1);
    await service.withdrawCardArtwork(db, event.id, owner.id);
    expect((await submissions())[0]?.status).toBe("withdrawn");
    await expect(service.withdrawCardArtwork(db, event.id, owner.id)).rejects.toMatchObject({
      code: "INVALID_TRANSITION",
    });
  });

  test("a brief needs no artwork and verifies its logo", async () => {
    const { owner, event } = await fixture();
    const check = verify();
    await service.submitCardArtwork(
      db,
      {
        kind: "brief",
        eventId: event.id,
        logoPublicId: "prod/organizer_logo/brief",
        colors: ["18181B", "C8F169"],
        note: "Ambiance stand-up",
      },
      owner.id,
      { verify: check },
    );
    expect(check).toHaveBeenCalledWith("organizer_logo", "prod/organizer_logo/brief");
    const [row] = await db.select().from(cardArtworkSubmissions);
    expect(row).toMatchObject({ kind: "brief", status: "submitted", artworkPublicId: null });
  });
});

describe("from artwork to an approved template", () => {
  test("admin creates the template, sends it, the organizer approves; audit rows", async () => {
    const { owner, admin, event } = await fixture();
    const { submissionId } = await service.submitCardArtwork(db, artwork(event.id), owner.id, {
      verify: verify(),
    });
    const { templateId } = await service.createTemplateFromArtwork(
      db,
      submissionId,
      admin.id,
      "Organizer artwork",
    );
    expect((await submissions())[0]).toMatchObject({ status: "in_progress", templateId });
    await expect(
      service.createTemplateFromArtwork(db, submissionId, admin.id, "Again"),
    ).rejects.toMatchObject({ code: "INVALID_TRANSITION" });
    // In progress: the organizer can no longer replace the file, only withdraw.
    await expect(
      service.submitCardArtwork(db, artwork(event.id), owner.id, { verify: verify() }),
    ).rejects.toMatchObject({ code: "INVALID_TRANSITION" });

    const { reviewId } = await sendCardTemplateForReview(
      db,
      { eventId: event.id, templateId },
      admin.id,
    );
    expect((await submissions())[0]?.status).toBe("template_ready");
    await decideCardTemplate(db, { eventId: event.id, reviewId, decision: "approve" }, owner.id);
    const [template] = await db
      .select()
      .from(cardTemplates)
      .where(eq(cardTemplates.id, templateId));
    expect(template).toMatchObject({ status: "approved", kind: "custom" });
    expect(template?.config).toMatchObject({ version: 2, artworkPublicId: ARTWORK });
    const [assigned] = await db
      .select({ templateId: events.cardTemplateId })
      .from(events)
      .where(eq(events.id, event.id));
    expect(assigned?.templateId).toBe(templateId);
    expect((await db.select().from(cardTemplateReviews))[0]?.status).toBe("approved");
    const actions = (await db.select({ action: auditLog.action }).from(auditLog)).map(
      (row) => row.action,
    );
    expect(actions).toEqual(
      expect.arrayContaining([
        "card_artwork.submitted",
        "card_template.created_from_artwork",
        "card_template.sent_for_review",
        "card_template.approved",
      ]),
    );
  });
});

describe("artwork cleanup", () => {
  const now = new Date("2026-11-21T03:00:00Z");
  const old = (public_id: string): CloudinaryAsset => ({
    public_id,
    asset_folder: "prod/card_artwork",
    resource_type: "image",
    type: "upload",
    format: "png",
    bytes: 1000,
    created_at: "2026-11-01T00:00:00Z",
  });

  test("keeps artwork of an approved template or an open submission; deletes withdrawn or replaced", async () => {
    const { owner, admin, organizer, event } = await fixture();
    await db.insert(cardTemplates).values({
      kind: "custom",
      organizerId: organizer.id,
      name: "Approved",
      status: "approved",
      approvedBy: owner.id,
      config: {
        version: 2,
        layout: "artwork_plate",
        kind: "custom",
        showAgencyLogo: false,
        orientation: "portrait",
        artworkPublicId: "prod/card_artwork/approved",
        plate: { style: "white" },
        fields: { dateTime: true },
        qrSizeMm: 37,
      },
    });
    // A withdrawn submission whose file the approved template also uses stays.
    await service.submitCardArtwork(
      db,
      artwork(event.id, { artworkPublicId: "prod/card_artwork/approved" }),
      owner.id,
      { verify: verify() },
    );
    await service.withdrawCardArtwork(db, event.id, owner.id);
    await service.submitCardArtwork(
      db,
      artwork(event.id, { artworkPublicId: "prod/card_artwork/replaced" }),
      owner.id,
      { verify: verify() },
    );
    await service.submitCardArtwork(
      db,
      artwork(event.id, { artworkPublicId: "prod/card_artwork/open" }),
      owner.id,
      { verify: verify() },
    );
    const other = await createEvent(db, {
      organizerId: organizer.id,
      createdBy: admin.id,
      customCardEnabled: true,
    });
    await service.submitCardArtwork(
      db,
      artwork(other.id, { artworkPublicId: "prod/card_artwork/withdrawn" }),
      owner.id,
      { verify: verify() },
    );
    await service.withdrawCardArtwork(db, other.id, owner.id);

    const remove = vi.fn(async (ids: string[]) => ids.length);
    const list = vi.fn(async (folder: string) => ({
      resources:
        folder === "prod/card_artwork"
          ? ["approved", "replaced", "open", "withdrawn"].map((id) =>
              old(`prod/card_artwork/${id}`),
            )
          : [],
    }));
    await cleanOrphanedMedia(now, { db, appEnv: "production", list, remove });
    expect(remove.mock.calls).toEqual([
      [["prod/card_artwork/replaced", "prod/card_artwork/withdrawn"], "upload"],
    ]);
  });
});
