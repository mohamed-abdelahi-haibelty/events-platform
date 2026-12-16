import { eq } from "drizzle-orm";
import type * as SessionModule from "@/lib/authz/session";
import { afterAll, beforeEach, describe, expect, inject, test, vi } from "vitest";
import { createTestDatabase } from "../helpers/db";
import { createEvent, createOrganizer, createUser } from "../helpers/factories";
import { auditLog } from "@/db/schema/audit";
import { eventClaims } from "@/db/schema/claims";
import { events } from "@/db/schema/events";
import { cities, domains, eventTypes } from "@/db/schema/taxonomy";

type Caller = { kind: "user" | "admin"; userId: string };
const state = vi.hoisted(() => {
  process.env.APP_ENV = "test";
  process.env.BETTER_AUTH_SECRET = "integration-seeded-events-secret-of-32-chars";
  return { caller: { kind: "user", userId: "" } as Caller };
});
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ cookie: "hec.session_token=fixture" }),
}));
vi.mock("next/cache", () => ({ updateTag: vi.fn(), cacheTag: vi.fn(), cacheLife: vi.fn() }));
// The router's navigation module needs a Next runtime; only the event path is built here.
vi.mock("@/lib/i18n/navigation", () => ({
  getPathname: ({ locale, href }: { locale: string; href: { params: { slug: string } } }) =>
    `/${locale}/events/${href.params.slug}`,
}));
vi.mock("@/lib/email/kick", () => ({ kickOutbox: vi.fn() }));
vi.mock("@/lib/auth/server", () => ({ auth: {} }));
vi.mock("@/lib/analytics/server", () => ({ trackServer: vi.fn() }));
vi.mock("@/lib/authz/session", async (original) => ({
  ...(await original<typeof SessionModule>()),
  readSession: async () => ({
    ok: true,
    value: { userId: state.caller.userId, role: state.caller.kind },
  }),
}));
const database = createTestDatabase(inject("databaseName"));
vi.mock("@/db", () => ({
  get db() {
    return database.db;
  },
}));

const { saveEventDraftAction } = await import("@/features/events/actions");
const { saveSeededDetailsAction, publishSeededEventAction, setEventButtonAction } =
  await import("@/features/events/seeded-actions");
const { getPublishedEventBySlug } = await import("@/features/events/queries");
const { updateTag } = await import("next/cache");

const names = { nameFr: "Nom", nameAr: "اسم", nameEn: "Name" };
let taxonomy: { domainId: string; eventTypeId: string; cityId: string };
let admin: Awaited<ReturnType<typeof createUser>>;
let organizer: Awaited<ReturnType<typeof createOrganizer>>;

beforeEach(async () => {
  await database.reset();
  vi.mocked(updateTag).mockClear();
  const [domain] = await database.db
    .insert(domains)
    .values({ slug: "culture", ...names })
    .returning();
  const [type] = await database.db
    .insert(eventTypes)
    .values({ slug: "concert", ...names })
    .returning();
  const [city] = await database.db
    .insert(cities)
    .values({ slug: "riyadh", ...names })
    .returning();
  if (!domain || !type || !city) throw new Error("Taxonomy fixtures were not inserted");
  taxonomy = { domainId: domain.id, eventTypeId: type.id, cityId: city.id };
  admin = await createUser(database.db, { role: "admin" });
  organizer = await createOrganizer(database.db);
  state.caller = { kind: "admin", userId: admin.id };
});
afterAll(() => database.close());

const asOrganizer = () => {
  state.caller = { kind: "user", userId: organizer.ownerUserId };
};
const save = (input: Record<string, unknown>) => saveEventDraftAction(input, "fr");
const createSeeded = (overrides: Record<string, unknown> = {}) =>
  save({
    step: "create_seeded",
    contentLocale: "fr",
    title: "Rashed Al Majid",
    startDate: "2027-03-10",
    startTime: "20:00",
    endDate: "2027-03-10",
    endTime: "23:00",
    timezone: "Asia/Riyadh",
    sourceLabel: "Affiche officielle (Instagram)",
    sourceUrl: "https://example.org/poster",
    organizerName: "Riyadh Season",
    organizerWebsiteUrl: "https://example.org",
    ...overrides,
  });
async function seededDraft() {
  const result = await createSeeded();
  if (!result.ok) throw new Error(result.error.code);
  return result.data.eventId;
}
async function completeSeeded() {
  const eventId = await seededDraft();
  const steps = [
    {
      step: "basics",
      eventId,
      contentLocale: "fr",
      translations: {
        fr: { title: "Rashed Al Majid", summary: "Concert.", description: "Une soirée." },
        ar: { title: "", summary: "", description: "" },
        en: { title: "", summary: "", description: "" },
      },
      domainId: taxonomy.domainId,
      eventTypeId: taxonomy.eventTypeId,
    },
    {
      step: "schedule",
      eventId,
      startDate: "2027-03-10",
      startTime: "20:00",
      endDate: "2027-03-10",
      endTime: "23:00",
      timezone: "Asia/Riyadh",
      days: [],
      isOnline: "false",
      cityId: taxonomy.cityId,
      venueName: "Mohammed Abdu Arena",
      venueAddress: "",
      mapLocation: "",
    },
  ];
  for (const input of steps) expect(await save(input)).toMatchObject({ ok: true });
  return eventId;
}
const row = async (id: string) =>
  (await database.db.select().from(events).where(eq(events.id, id)))[0];
const audits = (action: string) =>
  database.db.select().from(auditLog).where(eq(auditLog.action, action));
const button = (eventId: string, overrides: Record<string, unknown>) =>
  setEventButtonAction(
    { eventId, ctaMode: "register", ctaUrl: "", contactEmail: "", contactPhone: "", ...overrides },
    "fr",
  );

describe("only administrators add events without an organizer", () => {
  test("an administrator's seeded draft has no organizer, a source, and is audited", async () => {
    const eventId = await seededDraft();
    expect(await row(eventId)).toMatchObject({
      organizerId: null,
      createdBy: admin.id,
      status: "draft",
      sourceLabel: "Affiche officielle (Instagram)",
      sourceUrl: "https://example.org/poster",
      organizerName: "Riyadh Season",
      organizerWebsiteUrl: "https://example.org",
      ctaMode: "register",
    });
    expect(await audits("event.seeded")).toMatchObject([
      { actorId: admin.id, actorRole: "admin", entityType: "event", entityId: eventId },
    ]);
  });

  test("the source is required", async () => {
    const result = await createSeeded({ sourceLabel: "  " });
    expect(result).toMatchObject({ ok: false, error: { code: "VALIDATION_FAILED" } });
    expect(result.ok ? null : result.error.fields).toHaveProperty("sourceLabel");
  });

  test("a participant or an organizer cannot add one, edit one, or set its details", async () => {
    const eventId = await seededDraft();
    asOrganizer();
    expect(await createSeeded()).toMatchObject({ ok: false, error: { code: "FORBIDDEN" } });
    expect(
      await save({ step: "media", eventId, coverPublicId: "", websiteUrl: "https://evil.example" }),
    ).toMatchObject({ ok: false, error: { code: "FORBIDDEN" } });
    expect(
      await saveSeededDetailsAction({ eventId, sourceLabel: "Autre", sourceUrl: "" }, "fr"),
    ).toMatchObject({ ok: false, error: { code: "FORBIDDEN" } });
    expect(await publishSeededEventAction({ eventId }, "fr")).toMatchObject({
      ok: false,
      error: { code: "FORBIDDEN" },
    });
    expect(await database.db.select().from(events)).toHaveLength(1);
    expect(await row(eventId)).toMatchObject({
      status: "draft",
      sourceLabel: "Affiche officielle (Instagram)",
    });
  });

  test("an administrator edits the source of an added event, not of an organizer's", async () => {
    const eventId = await seededDraft();
    expect(
      await saveSeededDetailsAction(
        { eventId, sourceLabel: "Communiqué de presse", sourceUrl: "", organizerName: "" },
        "fr",
      ),
    ).toMatchObject({ ok: true });
    expect(await row(eventId)).toMatchObject({
      sourceLabel: "Communiqué de presse",
      sourceUrl: null,
      organizerName: null,
    });
    const owned = await createEvent(database.db, {
      organizerId: organizer.id,
      createdBy: organizer.ownerUserId,
      sourceLabel: null,
    });
    expect(
      await saveSeededDetailsAction({ eventId: owned.id, sourceLabel: "Source" }, "fr"),
    ).toMatchObject({ ok: false, error: { code: "FORBIDDEN" } });
  });
});

describe("direct publication", () => {
  test("an incomplete added event is not published", async () => {
    const eventId = await seededDraft();
    expect(await publishSeededEventAction({ eventId }, "fr")).toMatchObject({
      ok: false,
      error: { code: "EVENT_INCOMPLETE" },
    });
    expect((await row(eventId))?.status).toBe("draft");
  });

  test("a complete added event goes draft → published, audited, and shows its source", async () => {
    const eventId = await completeSeeded();
    expect(await publishSeededEventAction({ eventId }, "fr")).toMatchObject({
      ok: true,
      data: { status: "published" },
    });
    const published = await row(eventId);
    expect(published).toMatchObject({ status: "published", organizerId: null });
    expect(published?.publishedAt).toBeInstanceOf(Date);
    expect(await audits("event.published")).toMatchObject([
      { actorId: admin.id, actorRole: "admin", entityId: eventId },
    ]);
    expect(updateTag).toHaveBeenCalled();
    const page = await getPublishedEventBySlug(published?.slug ?? "", "fr");
    expect(page).toMatchObject({
      organizerId: null,
      organizer: null,
      sourceLabel: "Affiche officielle (Instagram)",
      organizerName: "Riyadh Season",
    });
    // Published once: publishing again is not a valid transition.
    expect(await publishSeededEventAction({ eventId }, "fr")).toMatchObject({
      ok: false,
      error: { code: "INVALID_TRANSITION" },
    });
  });

  test("an organizer's event is never published through this path", async () => {
    const owned = await createEvent(database.db, {
      organizerId: organizer.id,
      createdBy: organizer.ownerUserId,
      sourceLabel: null,
    });
    expect(await publishSeededEventAction({ eventId: owned.id }, "fr")).toMatchObject({
      ok: false,
      error: { code: "FORBIDDEN" },
    });
  });

  test("an administrator's date change on a published added event needs no re-check", async () => {
    const eventId = await completeSeeded();
    await publishSeededEventAction({ eventId }, "fr");
    const moved = {
      step: "schedule",
      eventId,
      startDate: "2027-03-11",
      startTime: "20:00",
      endDate: "2027-03-11",
      endTime: "23:00",
      timezone: "Asia/Riyadh",
      days: [],
      isOnline: "false",
      cityId: taxonomy.cityId,
      venueName: "Mohammed Abdu Arena",
      venueAddress: "",
      mapLocation: "",
      confirmed: "true",
    };
    expect(await save(moved)).toMatchObject({ ok: true });
    expect((await row(eventId))?.recheckRequestedAt).toBeNull();
    expect(await audits("event.dates_changed")).toMatchObject([{ actorRole: "admin" }]);
  });
});

describe("the main button", () => {
  test("only an administrator changes it, on any event", async () => {
    const owned = await createEvent(database.db, {
      organizerId: organizer.id,
      createdBy: organizer.ownerUserId,
      sourceLabel: null,
    });
    asOrganizer();
    expect(await button(owned.id, { ctaMode: "none" })).toMatchObject({
      ok: false,
      error: { code: "FORBIDDEN" },
    });
    expect((await row(owned.id))?.ctaMode).toBe("register");
    state.caller = { kind: "admin", userId: admin.id };
    expect(await button(owned.id, { ctaMode: "none" })).toMatchObject({ ok: true });
    expect((await row(owned.id))?.ctaMode).toBe("none");
  });

  test("each mode keeps only what it needs; every change is audited from → to", async () => {
    const eventId = await seededDraft();
    expect(
      await button(eventId, { ctaMode: "external_link", ctaUrl: "https://tickets.example.org" }),
    ).toMatchObject({ ok: true });
    expect(await row(eventId)).toMatchObject({
      ctaMode: "external_link",
      ctaUrl: "https://tickets.example.org",
    });
    expect(
      await button(eventId, {
        ctaMode: "contact",
        ctaUrl: "https://tickets.example.org",
        contactPhone: "+222 22 12 34 56",
      }),
    ).toMatchObject({ ok: true });
    expect(await row(eventId)).toMatchObject({
      ctaMode: "contact",
      ctaUrl: null,
      contactEmail: null,
      contactPhone: "+22222123456",
    });
    expect(await button(eventId, { ctaMode: "register" })).toMatchObject({ ok: true });
    expect(await row(eventId)).toMatchObject({ ctaMode: "register", contactPhone: null });
    const changes = await audits("event.button_changed");
    expect(changes.map((entry) => entry.metadata)).toEqual(
      expect.arrayContaining([
        { from: "register", to: "external_link" },
        { from: "external_link", to: "contact" },
        { from: "contact", to: "register" },
      ]),
    );
    expect(changes).toHaveLength(3);
  });

  test("a website is required to visit, an email or a phone to contact", async () => {
    const eventId = await seededDraft();
    const noUrl = await button(eventId, { ctaMode: "external_link" });
    expect(noUrl).toMatchObject({ ok: false, error: { code: "VALIDATION_FAILED" } });
    expect(noUrl.ok ? null : noUrl.error.fields).toHaveProperty("ctaUrl");
    const noContact = await button(eventId, { ctaMode: "contact" });
    expect(noContact).toMatchObject({ ok: false, error: { code: "VALIDATION_FAILED" } });
    expect(noContact.ok ? null : noContact.error.fields).toHaveProperty("contactEmail");
    expect((await row(eventId))?.ctaMode).toBe("register");
    expect(await audits("event.button_changed")).toHaveLength(0);
  });

  test("the database refuses a contact button without a contact on an added event", async () => {
    const eventId = await seededDraft();
    await expect(
      database.db.update(events).set({ ctaMode: "contact" }).where(eq(events.id, eventId)),
    ).rejects.toThrow();
  });
});

describe("the list of added events", () => {
  test("upcoming soonest first, past most recent first, searchable by title, with tab counts", async () => {
    const { countSeededEvents, getNextSeededEvent, getSeededFacts, listSeededEvents } =
      await import("@/features/events/seeded-queries");
    const { parseSeededListParams } = await import("@/features/events/lib/seeded-list");
    const day = 86_400_000;
    const at = (offset: number) => ({
      startsAt: new Date(Date.now() + offset * day),
      endsAt: new Date(Date.now() + offset * day + 3_600_000),
      createdBy: admin.id,
    });
    const later = await createEvent(database.db, at(20), {
      translations: [{ locale: "fr", title: "Salon du livre" }],
    });
    const soon = await createEvent(database.db, at(3), {
      translations: [
        { locale: "fr", title: "Forum des métiers" },
        { locale: "ar", title: "منتدى المهن" },
      ],
    });
    const old = await createEvent(database.db, at(-30), {
      translations: [{ locale: "fr", title: "Forum d'automne" }],
    });
    const recent = await createEvent(database.db, at(-2), {
      translations: [{ locale: "fr", title: "Concert de fin d'année" }],
    });
    await createEvent(database.db, { ...at(5), organizerId: organizer.id });
    state.caller = { kind: "admin", userId: admin.id };
    const ids = async (query: Record<string, string>) =>
      (await listSeededEvents(parseSeededListParams(query), "fr")).rows.map((row) => row.id);

    const upcoming = await ids({});
    expect(upcoming.indexOf(soon.id)).toBeLessThan(upcoming.indexOf(later.id));
    expect(upcoming).not.toContain(old.id);
    expect(await ids({ when: "past" })).toEqual([recent.id, old.id]);
    expect(await ids({ q: "forum", when: "past" })).toEqual([old.id]);
    expect(await ids({ q: "المهن" })).toEqual([soon.id]);
    expect(await ids({ q: "100%" })).toEqual([]);
    await expect(countSeededEvents("upcoming")).resolves.toEqual({
      total: 5,
      all: 3,
      pending: 0,
      unclaimed: 2,
      claimed: 1,
    });

    // A claim waiting on an ended event stays in the claims queue, whatever the time filter.
    await database.db.insert(eventClaims).values({
      eventId: old.id,
      organizerId: organizer.id,
      submittedBy: organizer.ownerUserId,
      message: "Nous avons organisé ce forum.",
    });
    expect(await ids({ tab: "pending" })).toEqual([old.id]);
    await expect(countSeededEvents("upcoming")).resolves.toMatchObject({ pending: 1, all: 3 });

    await expect(getSeededFacts(old.id)).resolves.toMatchObject({
      addedBy: admin.name,
      registeredCount: 0,
      pendingClaimId: expect.any(String) as string,
    });

    // The next event the team still manages, by date.
    await expect(getNextSeededEvent(soon)).resolves.toBe(later.id);
    await expect(getNextSeededEvent(later)).resolves.toBeNull();

    state.caller = { kind: "user", userId: organizer.ownerUserId };
    await expect(getSeededFacts(old.id)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(countSeededEvents("upcoming")).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});

describe("decisions on an added event", () => {
  test("an administrator unpublishes or cancels it with a reason, without an organizer", async () => {
    const { decideEventAction } = await import("@/features/events/moderation-actions");
    const decide = (input: Record<string, unknown>) => decideEventAction(input, "fr");
    const published = { createdBy: admin.id, status: "published" as const };
    const first = await createEvent(database.db, published);
    const second = await createEvent(database.db, published);
    state.caller = { kind: "admin", userId: admin.id };
    expect(
      await decide({
        eventId: first.id,
        decision: "unpublish",
        reason: "La source a retiré son annonce.",
      }),
    ).toMatchObject({ ok: true, data: { status: "archived" } });
    expect(
      await decide({
        eventId: second.id,
        decision: "cancel",
        reason: "Annulé par l'organisateur sur son site.",
      }),
    ).toMatchObject({ ok: true, data: { status: "cancelled" } });
    expect(await audits("event.unpublished")).toMatchObject([
      { entityId: first.id, metadata: { reason: "La source a retiré son annonce." } },
    ]);
    expect(await decide({ eventId: second.id, decision: "unpublish" })).toMatchObject({
      ok: false,
    });
  });
});
