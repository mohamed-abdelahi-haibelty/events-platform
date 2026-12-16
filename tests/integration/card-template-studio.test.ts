import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, inject, test, vi } from "vitest";

import { auditLog } from "@/db/schema/audit";
import { cardArtworkSubmissions } from "@/db/schema/card-artwork-submissions";
import { cardTemplateReviews } from "@/db/schema/card-template-reviews";
import { cardTemplates } from "@/db/schema/card-templates";
import { events } from "@/db/schema/events";
import { DEFAULT_CARD_DESIGN, STANDARD_CARD_TEMPLATE } from "@/features/cards/lib/template";
import type * as SessionModule from "@/lib/authz/session";
import { ok } from "@/lib/errors/result";
import { createTestDatabase } from "../helpers/db";
import { createEvent, createOrganizer, createUser } from "../helpers/factories";

const state = vi.hoisted(() => ({ userId: "" }));
vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ connection: async () => undefined, after: vi.fn() }));
vi.mock("@/lib/i18n/navigation", () => ({ getPathname: () => "/" }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ cookie: "hec.session_token=fixture" }),
}));
vi.mock("@/lib/auth/server", () => ({ auth: {} }));
vi.mock("@/lib/authz/session", async (original) => ({
  ...(await original<typeof SessionModule>()),
  readSession: async () =>
    state.userId
      ? { ok: true, value: { userId: state.userId, role: "admin" } }
      : { ok: false, code: "UNAUTHENTICATED" },
}));
const database = createTestDatabase(inject("databaseName"));
vi.mock("@/db", () => ({
  get db() {
    return database.db;
  },
}));
const db = database.db;
const templates = await import("@/features/cards/template-service");
const reviews = await import("@/features/cards/review-service");
const artwork = await import("@/features/cards/artwork-service");
const queries = await import("@/features/cards/template-queries");
const { listArtworkSubmissions } = await import("@/features/cards/artwork-queries");
const { countAdminQueues } = await import("@/lib/admin/queues");
const { seedCardTemplates } = await import("@/features/cards/seed");

beforeEach(() => database.reset());
afterAll(() => database.close());

async function fixture() {
  const owner = await createUser(db, { locale: "fr" });
  const admin = await createUser(db, { role: "admin", locale: "fr" });
  state.userId = admin.id;
  const organizer = await createOrganizer(db, { ownerUserId: owner.id, name: "Comedy Pod" });
  const newEvent = (title: string, startsInDays = 10) =>
    createEvent(
      db,
      {
        organizerId: organizer.id,
        createdBy: owner.id,
        status: "published",
        customCardEnabled: true,
        startsAt: new Date(Date.now() + startsInDays * 86_400_000),
        endsAt: new Date(Date.now() + (startsInDays + 1) * 86_400_000),
      },
      { translations: [{ locale: "fr", title }] },
    );
  const event = await newEvent("English Night");
  return { owner, admin, organizer, event, newEvent };
}

const draft = (organizerId: string, name: string, adminId: string, submissionId?: string) =>
  templates.saveCardTemplate(
    db,
    { id: null, organizerId, name, config: DEFAULT_CARD_DESIGN, submissionId },
    adminId,
  );

async function approved(fx: Awaited<ReturnType<typeof fixture>>, name = "Lagon") {
  const { id } = await draft(fx.organizer.id, name, fx.admin.id);
  const { reviewId } = await reviews.sendCardTemplateForReview(
    db,
    { eventId: fx.event.id, templateId: id },
    fx.admin.id,
  );
  await reviews.decideCardTemplate(
    db,
    { eventId: fx.event.id, reviewId, decision: "approve" },
    fx.owner.id,
  );
  return id;
}

const actions = async () =>
  (await db.select({ action: auditLog.action }).from(auditLog)).map((row) => row.action);
const templateOf = async (eventId: string) =>
  (await db.select({ id: events.cardTemplateId }).from(events).where(eq(events.id, eventId)))[0]
    ?.id;

describe("answering a brief", () => {
  test("the new draft claims the organizer's brief, once", async () => {
    const fx = await fixture();
    const { submissionId } = await artwork.submitCardArtwork(
      db,
      {
        kind: "brief",
        eventId: fx.event.id,
        logoPublicId: null,
        colors: ["18181B", "C8F169"],
        note: "Stand-up",
      },
      fx.owner.id,
      { verify: vi.fn(async (_kind: string, publicId: string) => ok({ publicId })) as never },
    );
    const { id } = await draft(fx.organizer.id, "Brief", fx.admin.id, submissionId);
    const [submission] = await db.select().from(cardArtworkSubmissions);
    expect(submission).toMatchObject({ status: "in_progress", templateId: id });
    await expect(draft(fx.organizer.id, "Again", fx.admin.id, submissionId)).rejects.toMatchObject({
      code: "INVALID_TRANSITION",
    });
    const other = await createOrganizer(db);
    await expect(draft(other.id, "Other", fx.admin.id, submissionId)).rejects.toThrow();
    expect(await db.select().from(cardTemplates)).toHaveLength(1);
  });
});

describe("managing a design", () => {
  test("duplicate copies the design as a new draft for the same organizer", async () => {
    const fx = await fixture();
    const source = await approved(fx);
    const { id } = await templates.duplicateCardTemplate(db, source, "Lagon (copie)", fx.admin.id);
    const [copy] = await db.select().from(cardTemplates).where(eq(cardTemplates.id, id));
    expect(copy).toMatchObject({
      kind: "custom",
      status: "draft",
      organizerId: fx.organizer.id,
      name: "Lagon (copie)",
    });
    expect(await actions()).toContain("card_template.duplicated");
  });

  test("withdrawing a sent design makes it editable again", async () => {
    const fx = await fixture();
    const { id } = await draft(fx.organizer.id, "Draft", fx.admin.id);
    await reviews.sendCardTemplateForReview(
      db,
      { eventId: fx.event.id, templateId: id },
      fx.admin.id,
    );
    await expect(reviews.withdrawCardTemplateReview(db, id, fx.admin.id)).resolves.toEqual({
      eventId: fx.event.id,
    });
    expect(await db.select().from(cardTemplateReviews)).toHaveLength(0);
    await expect(reviews.withdrawCardTemplateReview(db, id, fx.admin.id)).rejects.toMatchObject({
      code: "INVALID_TRANSITION",
    });
    await expect(
      templates.saveCardTemplate(
        db,
        { id, organizerId: fx.organizer.id, name: "Edited", config: DEFAULT_CARD_DESIGN },
        fx.admin.id,
      ),
    ).resolves.toMatchObject({ id });
    expect(await actions()).toContain("card_template.review_withdrawn");
  });

  test("assign to several events is all or none; unassign only the design in use", async () => {
    const fx = await fixture();
    const id = await approved(fx);
    const second = await fx.newEvent("Second Night", 20);
    const third = await fx.newEvent("Third Night", 30);
    const foreign = await createEvent(db, { status: "published", customCardEnabled: true });
    await expect(
      reviews.assignApprovedCardTemplateToEvents(
        db,
        { templateId: id, eventIds: [second.id, foreign.id] },
        fx.admin.id,
      ),
    ).rejects.toBeDefined();
    expect(await templateOf(second.id)).toBeNull();

    await reviews.assignApprovedCardTemplateToEvents(
      db,
      { templateId: id, eventIds: [third.id, second.id, third.id] },
      fx.admin.id,
    );
    expect(await templateOf(second.id)).toBe(id);
    expect(await templateOf(third.id)).toBe(id);

    await reviews.unassignCardTemplate(db, { eventId: second.id, templateId: id }, fx.admin.id);
    expect(await templateOf(second.id)).toBeNull();
    await expect(
      reviews.unassignCardTemplate(db, { eventId: second.id, templateId: id }, fx.admin.id),
    ).rejects.toMatchObject({ code: "INVALID_TRANSITION" });
    expect(await actions()).toContain("card_template.unassigned");
  });

  test("restore puts the original standard card back", async () => {
    const fx = await fixture();
    await seedCardTemplates(db);
    const [standard] = await db
      .select()
      .from(cardTemplates)
      .where(eq(cardTemplates.kind, "standard"));
    if (!standard) throw new Error("Missing standard template fixture");
    await templates.saveCardTemplate(
      db,
      {
        id: standard.id,
        organizerId: null,
        name: standard.name,
        config: { ...DEFAULT_CARD_DESIGN, kind: "standard", showAgencyLogo: true },
      },
      fx.admin.id,
    );
    await templates.restoreStandardCard(db, fx.admin.id);
    const [restored] = await db
      .select({ config: cardTemplates.config })
      .from(cardTemplates)
      .where(eq(cardTemplates.id, standard.id));
    expect(restored?.config).toEqual(STANDARD_CARD_TEMPLATE.config);
    expect(await actions()).toContain("card_template.restored");
  });
});

describe("admin lists", () => {
  test("designs sent back come first; tabs, counts, search and paging", async () => {
    const fx = await fixture();
    const live = await approved(fx, "Approuvé");
    const { id: plain } = await draft(fx.organizer.id, "Brouillon", fx.admin.id);
    const { id: sent } = await draft(fx.organizer.id, "Renvoyé", fx.admin.id);
    const { reviewId } = await reviews.sendCardTemplateForReview(
      db,
      { eventId: fx.event.id, templateId: sent },
      fx.admin.id,
    );
    await reviews.decideCardTemplate(
      db,
      { eventId: fx.event.id, reviewId, decision: "request_changes", comment: "Plus grand" },
      fx.owner.id,
    );
    const read = { tab: "all", search: null, cursor: null, back: false } as const;
    const all = await queries.listCardTemplates(read);
    if (!all.ok) throw new Error("List refused");
    expect(all.value.rows.map((row) => row.id)[0]).toBe(sent);
    expect(all.value.counts).toMatchObject({ all: 3, changes: 1, draft: 1, approved: 1 });
    const stages = Object.fromEntries(all.value.rows.map((row) => [row.id, row.stage]));
    expect(stages).toEqual({ [sent]: "changes", [plain]: "draft", [live]: "approved" });
    expect(all.value.rows[0]?.touchedAt).toBeInstanceOf(Date);

    const drafts = await queries.listCardTemplates({ ...read, tab: "draft" });
    expect(drafts.ok && drafts.value.rows.map((row) => row.id)).toEqual([plain]);
    const found = await queries.listCardTemplates({ ...read, search: "comedy" });
    expect(found.ok && found.value.rows).toHaveLength(3);
    const none = await queries.listCardTemplates({ ...read, search: "100%_" });
    expect(none.ok && none.value.rows).toHaveLength(0);
  });

  test("the organizer's events show which design each one uses", async () => {
    const fx = await fixture();
    const id = await approved(fx);
    const rows = await queries.listTemplateEvents(fx.organizer.id, "fr");
    expect(rows).toEqual([
      expect.objectContaining({ id: fx.event.id, templateId: id, title: "English Night" }),
    ]);
  });

  test("open requests count in the admin queue and list soonest event first", async () => {
    const fx = await fixture();
    const later = await fx.newEvent("Later", 40);
    const submit = (eventId: string) =>
      artwork.submitCardArtwork(
        db,
        { kind: "brief", eventId, logoPublicId: null, colors: ["18181B", "C8F169"], note: "" },
        fx.owner.id,
        { verify: vi.fn(async (_kind: string, publicId: string) => ok({ publicId })) as never },
      );
    await submit(later.id);
    await submit(fx.event.id);
    const queue = (await countAdminQueues(db)).find((row) => row.key === "cardRequests");
    expect(queue).toMatchObject({ path: "/admin/templates", count: 2 });
    const requests = await listArtworkSubmissions("fr");
    expect(requests.total).toBe(2);
    expect(requests.rows.map((row) => row.eventId)).toEqual([fx.event.id, later.id]);
  });
});
