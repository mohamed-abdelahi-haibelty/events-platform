import { randomBytes } from "node:crypto";

import { and, eq } from "drizzle-orm";
import type * as SessionModule from "@/lib/authz/session";
import { afterAll, beforeEach, describe, expect, inject, test, vi } from "vitest";
import { createTestDatabase } from "../helpers/db";
import { createEvent, createOrganizer, createUser } from "../helpers/factories";
import { auditLog } from "@/db/schema/audit";
import { emailOutbox } from "@/db/schema/email";
import { eventDays, events, eventTranslations } from "@/db/schema/events";
import { optionRequestEvents, optionRequests } from "@/db/schema/options";
import { eventQuestions } from "@/db/schema/questions";
import { organizers } from "@/db/schema/organizers";
import { registrations } from "@/db/schema/registrations";
import { cities, domains, eventTypes } from "@/db/schema/taxonomy";

const state = vi.hoisted(() => {
  process.env.APP_ENV = "test";
  process.env.BETTER_AUTH_SECRET = "integration-authoring-secret-of-32-characters";
  return { actor: { userId: "" } };
});
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ cookie: "hec.session_token=fixture" }),
}));
vi.mock("next/cache", () => ({ updateTag: vi.fn(), cacheTag: vi.fn(), cacheLife: vi.fn() }));
vi.mock("@/lib/auth/server", () => ({ auth: {} }));
vi.mock("@/lib/analytics/server", () => ({ trackServer: vi.fn() }));
vi.mock("@/lib/email/kick", () => ({ kickOutbox: vi.fn() }));
vi.mock("@/lib/authz/session", async (original) => ({
  ...(await original<typeof SessionModule>()),
  readSession: async () => ({ ok: true, value: { userId: state.actor.userId, role: "user" } }),
}));
const database = createTestDatabase(inject("databaseName"));
vi.mock("@/db", () => ({
  get db() {
    return database.db;
  },
}));
const { saveEventDraftAction } = await import("@/features/events/actions");
const {
  submitEventAction,
  withdrawSubmissionAction,
  cancelEventAction,
  deleteDraftAction,
  duplicateEventAction,
} = await import("@/features/events/lifecycle-actions");
const { getEventForOwner, getPublishedEventBySlug } = await import("@/features/events/queries");
const { updateTag } = await import("next/cache");
const { trackServer } = await import("@/lib/analytics/server");

let organizer: Awaited<ReturnType<typeof createOrganizer>>;
let taxonomy: { domainId: string; eventTypeId: string; cityId: string };
const names = { nameFr: "Nom", nameAr: "اسم", nameEn: "Name" };

beforeEach(async () => {
  await database.reset();
  vi.mocked(updateTag).mockClear();
  vi.mocked(trackServer).mockClear();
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
    .values({ slug: "nouakchott", ...names })
    .returning();
  if (!domain || !type || !city) throw new Error("Taxonomy fixtures were not inserted");
  taxonomy = { domainId: domain.id, eventTypeId: type.id, cityId: city.id };
  organizer = await createOrganizer(database.db);
  state.actor.userId = organizer.ownerUserId;
});
afterAll(() => database.close());

const save = (input: Record<string, unknown>) => saveEventDraftAction(input, "fr");
const create = (overrides: Record<string, unknown> = {}) =>
  save({
    step: "create",
    organizerId: organizer.id,
    contentLocale: "fr",
    title: "Prison Island",
    startDate: "2027-03-10",
    startTime: "09:00",
    endDate: "2027-03-12",
    endTime: "17:00",
    timezone: "Africa/Nouakchott",
    ...overrides,
  });
async function draft() {
  const result = await create();
  if (!result.ok) throw new Error(result.error.code);
  return result.data.eventId;
}
const basics = (eventId: string) => ({
  step: "basics",
  eventId,
  contentLocale: "fr",
  translations: {
    fr: {
      title: "Prison Island",
      summary: "Jeux d'évasion en équipe.",
      description: "Trois jours d'énigmes.",
    },
    ar: { title: "", summary: "", description: "" },
    en: { title: "", summary: "", description: "" },
  },
  domainId: taxonomy.domainId,
  eventTypeId: taxonomy.eventTypeId,
});
const schedule = (eventId: string, overrides: Record<string, unknown> = {}) => ({
  step: "schedule",
  eventId,
  startDate: "2027-03-10",
  startTime: "09:00",
  endDate: "2027-03-12",
  endTime: "17:00",
  timezone: "Africa/Nouakchott",
  days: [],
  isOnline: "false",
  cityId: taxonomy.cityId,
  venueName: "Palais des congrès",
  venueAddress: "",
  mapLocation: "",
  ...overrides,
});
const registration = (eventId: string, overrides: Record<string, unknown> = {}) => ({
  step: "registration",
  eventId,
  opensDate: "",
  opensTime: "",
  closesDate: "",
  closesTime: "",
  entryType: "paid",
  priceText: "500 MRU",
  limitCapacity: "true",
  capacity: "120",
  showRegisteredCount: "false",
  ...overrides,
});
async function completeDraft() {
  const eventId = await draft();
  for (const input of [basics(eventId), schedule(eventId), registration(eventId)])
    expect(await save(input)).toMatchObject({ ok: true });
  return eventId;
}

test("a draft is created with one translation and one entry per day", async () => {
  const eventId = await draft();
  const [event] = await database.db.select().from(events).where(eq(events.id, eventId));
  expect(event).toMatchObject({ status: "draft", organizerId: organizer.id, contentLocale: "fr" });
  expect(event?.slug).toMatch(/^prison-island-[a-z0-9]{8}$/);
  const days = await database.db.select().from(eventDays).where(eq(eventDays.eventId, eventId));
  expect(days.map((day) => day.dayDate).sort()).toEqual(["2027-03-10", "2027-03-11", "2027-03-12"]);
  expect(trackServer).toHaveBeenCalledWith(null, "event_draft_created", { duplicate: false });
});

test("autosave of a partial draft never violates database constraints", async () => {
  const eventId = await draft();
  // Partial steps save; inconsistent ones are refused as expected failures, never as bugs.
  const attempts: [Record<string, unknown>, string | null][] = [
    [{ ...basics(eventId), domainId: "", eventTypeId: "" }, null],
    [
      { ...basics(eventId), translations: { ...basics(eventId).translations, fr: { title: "" } } },
      "VALIDATION_FAILED",
    ],
    [schedule(eventId, { cityId: "", venueName: "" }), null],
    [schedule(eventId, { endDate: "2027-03-09" }), "VALIDATION_FAILED"],
    [schedule(eventId, { mapLocation: "18.08" }), "VALIDATION_FAILED"],
    [schedule(eventId, { mapLocation: "https://maps.app.goo.gl/AbCdEf" }), "VALIDATION_FAILED"],
    [
      schedule(eventId, {
        days: [{ date: "2027-03-11", label: "J2", start: "18:00", end: "17:00" }],
      }),
      "VALIDATION_FAILED",
    ],
    [registration(eventId, { capacity: "" }), "VALIDATION_FAILED"],
    [registration(eventId, { limitCapacity: "false" }), "VALIDATION_FAILED"],
    [registration(eventId, { entryType: "free", limitCapacity: "false", capacity: "" }), null],
    [registration(eventId, { capacity: "0" }), "VALIDATION_FAILED"],
    [
      registration(eventId, { closesDate: "2027-03-13", closesTime: "10:00" }),
      "REGISTRATION_WINDOW_CONFLICT",
    ],
    [
      registration(eventId, { opensDate: "2027-03-11", opensTime: "10:00" }),
      "REGISTRATION_WINDOW_CONFLICT",
    ],
    [registration(eventId, { closesDate: "2027-03-12", closesTime: "17:00" }), null],
    // Shortening the event below the saved closing date is refused, not left inconsistent.
    [schedule(eventId, { endDate: "2027-03-11" }), "REGISTRATION_WINDOW_CONFLICT"],
    [
      {
        step: "programme",
        eventId,
        translations: {
          fr: { program: [{ time: "09:00", title: "Accueil" }] },
          ar: { program: [{ time: "09:00", title: "استقبال" }] },
        },
      },
      null,
    ],
    [
      { step: "media", eventId, coverPublicId: "", websiteUrl: "http://insecure.example" },
      "VALIDATION_FAILED",
    ],
    [{ step: "media", eventId, coverPublicId: "", websiteUrl: "" }, null],
    [
      {
        step: "sponsors",
        eventId,
        seekingSponsors: "true",
        sponsorContactName: "",
        sponsorContactEmail: "",
      },
      null,
    ],
  ];
  for (const [input, code] of attempts) {
    const result = await save(input);
    expect(result.ok ? null : result.error.code, JSON.stringify(input)).toBe(code);
  }
  const [event] = await database.db.select().from(events).where(eq(events.id, eventId));
  expect(event).toMatchObject({
    entryType: "paid",
    capacity: 120,
    cityId: null,
    registrationClosesAt: new Date("2027-03-12T17:00Z"),
  });
  // The Arabic translation does not exist, so it gets no programme.
  const translations = await database.db
    .select()
    .from(eventTranslations)
    .where(eq(eventTranslations.eventId, eventId));
  expect(translations.map((row) => [row.locale, row.program.length])).toEqual([["fr", 1]]);
});

test("a new event shares the phone number by default", async () => {
  const eventId = await draft();
  const rows = await database.db
    .select({ kind: eventQuestions.kind, profileField: eventQuestions.profileField })
    .from(eventQuestions)
    .where(eq(eventQuestions.eventId, eventId));
  expect(rows).toEqual([{ kind: "profile", profileField: "phone" }]);
});

test("a map link or coordinates give the place's position", async () => {
  const eventId = await draft();
  const link = "https://www.google.com/maps/place/X/@18.09,-15.97,17z/data=!3d18.0912!4d-15.9734";
  expect(await save(schedule(eventId, { mapLocation: link }))).toMatchObject({ ok: true });
  const position = () =>
    database.db
      .select({ latitude: events.latitude, longitude: events.longitude })
      .from(events)
      .where(eq(events.id, eventId));
  expect(await position()).toEqual([{ latitude: 18.0912, longitude: -15.9734 }]);
  expect(await save(schedule(eventId, { mapLocation: "" }))).toMatchObject({ ok: true });
  expect(await position()).toEqual([{ latitude: null, longitude: null }]);
});

describe("languages", () => {
  const texts = async (eventId: string) =>
    (
      await database.db
        .select({
          locale: eventTranslations.locale,
          title: eventTranslations.title,
          audience: eventTranslations.targetAudience,
          program: eventTranslations.program,
        })
        .from(eventTranslations)
        .where(eq(eventTranslations.eventId, eventId))
    ).sort((a, b) => a.locale.localeCompare(b.locale));
  const translation = (eventId: string, overrides: Record<string, unknown> = {}) => ({
    step: "translation",
    eventId,
    locale: "ar",
    title: "سجن الجزيرة",
    summary: "",
    description: "",
    targetAudience: "الطلاب",
    program: [{ time: "09:00", title: "استقبال", speaker: "", description: "" }],
    ...overrides,
  });

  test("a translation is saved with its programme, and removed once emptied", async () => {
    const eventId = await draft();
    expect(await save(translation(eventId))).toMatchObject({ ok: true });
    expect(await texts(eventId)).toEqual([
      {
        locale: "ar",
        title: "سجن الجزيرة",
        audience: "الطلاب",
        program: [{ time: "09:00", title: "استقبال" }],
      },
      { locale: "fr", title: "Prison Island", audience: null, program: [] },
    ]);
    // The content language's text does not touch the translation.
    const main = { ...basics(eventId), translations: { fr: basics(eventId).translations.fr } };
    expect(await save(main)).toMatchObject({ ok: true });
    expect((await texts(eventId)).map((row) => row.locale)).toEqual(["ar", "fr"]);
    const emptied = translation(eventId, { title: "", targetAudience: "", program: [] });
    expect(await save(emptied)).toMatchObject({ ok: true });
    expect((await texts(eventId)).map((row) => row.locale)).toEqual(["fr"]);
  });

  test("a started translation needs a title; the content language is not a translation", async () => {
    const eventId = await draft();
    for (const input of [
      translation(eventId, { title: "" }),
      translation(eventId, { locale: "fr", title: "Autre titre" }),
    ]) {
      const result = await save(input);
      expect(result.ok ? null : result.error.code).toBe("VALIDATION_FAILED");
    }
  });

  test("a changed content language moves the saved text, unless a translation holds it", async () => {
    const eventId = await draft();
    expect(
      await save({
        step: "programme",
        eventId,
        translations: { fr: { program: [{ time: "09:00", title: "Welcome" }] } },
      }),
    ).toMatchObject({ ok: true });
    const relabelled = {
      ...basics(eventId),
      contentLocale: "en",
      translations: { en: { title: "Prison Island", summary: "", description: "" } },
    };
    expect(await save(relabelled)).toMatchObject({ ok: true });
    expect(await texts(eventId)).toEqual([
      {
        locale: "en",
        title: "Prison Island",
        audience: null,
        program: [{ time: "09:00", title: "Welcome" }],
      },
    ]);
    expect(await save(translation(eventId, { locale: "fr", title: "Île prison" }))).toMatchObject({
      ok: true,
    });
    const taken = await save({
      ...relabelled,
      contentLocale: "fr",
      translations: { fr: { title: "Prison Island", summary: "", description: "" } },
    });
    expect(taken.ok ? null : taken.error.code).toBe("TRANSLATION_EXISTS");
  });
});

test("edited day labels and hours are kept by date", async () => {
  const eventId = await draft();
  const result = await save(
    schedule(eventId, {
      days: [{ date: "2027-03-11", label: "Journée pro", start: "10:00", end: "12:00" }],
    }),
  );
  expect(result).toMatchObject({ ok: true });
  const [day] = await database.db
    .select()
    .from(eventDays)
    .where(and(eq(eventDays.eventId, eventId), eq(eventDays.dayDate, "2027-03-11")));
  expect(day).toMatchObject({
    label: "Journée pro",
    startsAt: new Date("2027-03-11T10:00Z"),
    endsAt: new Date("2027-03-11T12:00Z"),
  });
});

/** A confirmed registrant of the event (direct insert). */
async function addRegistrant(eventId: string) {
  const person = await createUser(database.db);
  const [row] = await database.db
    .insert(registrations)
    .values({
      eventId,
      userId: person.id,
      sharedProfile: { first_name: "Aïcha", last_name: "Mint Ahmed" },
      consentPolicyVersion: "fixture",
      consentedAt: new Date(),
      cardToken: randomBytes(16).toString("base64url"),
      qrNonce: randomBytes(12).toString("base64url"),
      createdBy: person.id,
    })
    .returning({ id: registrations.id });
  if (!row) throw new Error("Registration fixture was not inserted");
  return row.id;
}

describe("ownership", () => {
  test("an organizer cannot read, edit or submit another organizer's event", async () => {
    const eventId = await completeDraft();
    const other = await createOrganizer(database.db);
    state.actor.userId = other.ownerUserId;
    await expect(getEventForOwner(eventId)).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(await save(basics(eventId))).toMatchObject({ ok: false, error: { code: "FORBIDDEN" } });
    for (const action of [submitEventAction, withdrawSubmissionAction, duplicateEventAction])
      expect(await action({ eventId }, "fr")).toMatchObject({
        ok: false,
        error: { code: "FORBIDDEN" },
      });
    expect(
      await cancelEventAction({ eventId, reason: "Salle indisponible", confirm: true }, "fr"),
    ).toMatchObject({ ok: false, error: { code: "FORBIDDEN" } });
    // Nor create a draft under the other organizer.
    expect(await create()).toMatchObject({ ok: false, error: { code: "FORBIDDEN" } });
    const [event] = await database.db.select().from(events).where(eq(events.id, eventId));
    expect(event?.status).toBe("draft");
  });

  test.each(["pending", "suspended", "rejected"] as const)(
    "a %s organizer cannot create or submit",
    async (status) => {
      const eventId = await completeDraft();
      await database.db.update(organizers).set({ status }).where(eq(organizers.id, organizer.id));
      expect(await create()).toMatchObject({ ok: false, error: { code: "FORBIDDEN" } });
      expect(await submitEventAction({ eventId }, "fr")).toMatchObject({
        ok: false,
        error: { code: "FORBIDDEN" },
      });
      expect(await save(basics(eventId))).toMatchObject({ ok: false });
    },
  );
});

describe("submission", () => {
  test("an incomplete draft cannot be submitted", async () => {
    const eventId = await draft();
    expect(await submitEventAction({ eventId }, "fr")).toMatchObject({
      ok: false,
      error: { code: "EVENT_INCOMPLETE" },
    });
  });

  test("a complete draft is submitted, audited, and not public until moderated", async () => {
    const eventId = await completeDraft();
    const result = await submitEventAction({ eventId }, "fr");
    expect(result).toMatchObject({ ok: true, data: { status: "submitted" } });
    const [event] = await database.db.select().from(events).where(eq(events.id, eventId));
    expect(event?.status).toBe("submitted");
    expect(event?.submittedAt).toBeInstanceOf(Date);
    expect(await getPublishedEventBySlug(event?.slug ?? "", "fr")).toBeNull();
    const audit = await database.db.select().from(auditLog).where(eq(auditLog.entityId, eventId));
    expect(audit.map((row) => row.action)).toEqual(["event.submitted"]);
    expect(trackServer).toHaveBeenCalledWith(null, "event_submitted", { resubmission: false });
    // In review: no edits until withdrawn.
    expect(await save(basics(eventId))).toMatchObject({
      ok: false,
      error: { code: "EVENT_NOT_EDITABLE" },
    });
    expect(await withdrawSubmissionAction({ eventId }, "fr")).toMatchObject({ ok: true });
    expect(await save(basics(eventId))).toMatchObject({ ok: true });
  });

  test("a rejected event is resubmitted after edits", async () => {
    const eventId = await completeDraft();
    await database.db
      .update(events)
      .set({ status: "rejected", moderationReason: "Lieu à préciser" })
      .where(eq(events.id, eventId));
    expect(await save(schedule(eventId, { venueName: "Salle 2" }))).toMatchObject({ ok: true });
    expect(await submitEventAction({ eventId }, "fr")).toMatchObject({ ok: true });
    const [event] = await database.db.select().from(events).where(eq(events.id, eventId));
    expect(event).toMatchObject({ status: "submitted", moderationReason: null });
    expect(trackServer).toHaveBeenCalledWith(null, "event_submitted", { resubmission: true });
  });
});

describe("published events", () => {
  async function published() {
    const eventId = await completeDraft();
    await database.db
      .update(events)
      .set({ status: "published", registeredCount: 50 })
      .where(eq(events.id, eventId));
    const [event] = await database.db.select().from(events).where(eq(events.id, eventId));
    if (!event) throw new Error("missing");
    vi.mocked(updateTag).mockClear();
    return event;
  }
  const tags = (event: { id: string; slug: string }) => [
    [`event:${event.id}`],
    [`event-slug:${event.slug}`],
    ["events:list"],
  ];

  test("editing a description invalidates the event, its address and the lists", async () => {
    const event = await published();
    const input = basics(event.id);
    input.translations.fr.summary = "Nouveau résumé.";
    expect(await save(input)).toMatchObject({ ok: true });
    expect(vi.mocked(updateTag).mock.calls).toEqual(tags(event));
    const [after] = await database.db.select().from(events).where(eq(events.id, event.id));
    expect(after?.slug).toBe(event.slug);
  });

  test("a date or venue change needs confirmation, is logged and asks for a re-check", async () => {
    const event = await published();
    expect(await save(schedule(event.id, { endTime: "18:00" }))).toMatchObject({
      ok: false,
      error: { code: "CONFIRMATION_REQUIRED" },
    });
    expect(updateTag).not.toHaveBeenCalled();
    expect(
      await save(schedule(event.id, { endTime: "18:00", venueName: "Salle 2", confirmed: "true" })),
    ).toMatchObject({ ok: true });
    const [after] = await database.db.select().from(events).where(eq(events.id, event.id));
    expect(after?.recheckRequestedAt).toBeInstanceOf(Date);
    const audit = await database.db.select().from(auditLog).where(eq(auditLog.entityId, event.id));
    expect(audit.map((row) => row.action).sort()).toEqual([
      "event.dates_changed",
      "event.venue_changed",
    ]);
    expect(vi.mocked(updateTag).mock.calls).toEqual(tags(event));
  });

  test("capacity below the registered count is refused", async () => {
    const event = await published();
    expect(await save(registration(event.id, { capacity: "49" }))).toMatchObject({
      ok: false,
      error: { code: "CAPACITY_BELOW_REGISTERED" },
    });
    expect(await save(registration(event.id, { capacity: "50" }))).toMatchObject({ ok: true });
  });

  test("a published event cannot lose a required element", async () => {
    const event = await published();
    expect(await save(schedule(event.id, { venueName: "", confirmed: "true" }))).toMatchObject({
      ok: false,
      error: { code: "EVENT_INCOMPLETE" },
    });
  });

  test("cancelling records the reason and invalidates the public page", async () => {
    const event = await published();
    const registrationId = await addRegistrant(event.id);
    expect(
      await cancelEventAction({ eventId: event.id, reason: "", confirm: true }, "fr"),
    ).toMatchObject({ ok: false, error: { code: "VALIDATION_FAILED" } });
    expect(
      await cancelEventAction(
        { eventId: event.id, reason: "Salle indisponible", confirm: true },
        "fr",
      ),
    ).toMatchObject({ ok: true });
    const [after] = await database.db.select().from(events).where(eq(events.id, event.id));
    expect(after?.status).toBe("cancelled");
    // The registrant is told once.
    const notices = await database.db
      .select({ dedupeKey: emailOutbox.dedupeKey })
      .from(emailOutbox)
      .where(eq(emailOutbox.template, "event-cancelled"));
    expect(notices).toEqual([{ dedupeKey: `event-cancelled:${registrationId}` }]);
    const [audit] = await database.db
      .select()
      .from(auditLog)
      .where(eq(auditLog.entityId, event.id));
    expect(audit).toMatchObject({
      action: "event.cancelled",
      metadata: { reason: "Salle indisponible" },
    });
    expect(vi.mocked(updateTag).mock.calls).toEqual(tags(event));
  });

  test("duplicating makes a new draft without registrations or address", async () => {
    const event = await published();
    const result = await duplicateEventAction({ eventId: event.id }, "fr");
    if (!result.ok) throw new Error(result.error.code);
    const [copy] = await database.db
      .select()
      .from(events)
      .where(eq(events.id, result.data.eventId));
    expect(copy).toMatchObject({
      status: "draft",
      registeredCount: 0,
      publishedAt: null,
      capacity: 120,
      entryType: "paid",
      organizerId: organizer.id,
    });
    expect(copy?.slug).not.toBe(event.slug);
    const days = await database.db
      .select()
      .from(eventDays)
      .where(eq(eventDays.eventId, result.data.eventId));
    expect(days).toHaveLength(3);
  });
});

describe("deleting a draft", () => {
  async function requestOption(eventId: string, values: Record<string, unknown> = {}) {
    const [request] = await database.db
      .insert(optionRequests)
      .values({ eventId, option: "qr_scan", requestedBy: organizer.ownerUserId, ...values })
      .returning({ id: optionRequests.id });
    if (!request) throw new Error("Option request was not inserted");
    await database.db.insert(optionRequestEvents).values({
      optionRequestId: request.id,
      toStatus: "requested",
      actorId: organizer.ownerUserId,
      actorRole: "organizer",
    });
    return request.id;
  }
  const exists = async (eventId: string) =>
    (await database.db.select({ id: events.id }).from(events).where(eq(events.id, eventId)))
      .length === 1;

  test("removes the event with its content, and leaves an audit entry", async () => {
    const eventId = await completeDraft();
    expect(await deleteDraftAction({ eventId }, "fr")).toMatchObject({ ok: true });
    expect(await exists(eventId)).toBe(false);
    expect(
      await database.db
        .select({ id: eventTranslations.id })
        .from(eventTranslations)
        .where(eq(eventTranslations.eventId, eventId)),
    ).toEqual([]);
    const audit = await database.db.select().from(auditLog).where(eq(auditLog.entityId, eventId));
    expect(audit.map((row) => row.action)).toEqual(["event.draft_deleted"]);
  });

  test("withdraws an option request still waiting for the agency's call", async () => {
    const eventId = await draft();
    const requestId = await requestOption(eventId);
    expect(await deleteDraftAction({ eventId }, "fr")).toMatchObject({ ok: true });
    expect(await exists(eventId)).toBe(false);
    expect(
      await database.db.select().from(optionRequests).where(eq(optionRequests.id, requestId)),
    ).toEqual([]);
    const [audit] = await database.db
      .select()
      .from(auditLog)
      .where(eq(auditLog.entityId, requestId));
    expect(audit).toMatchObject({
      action: "option_request.cancelled",
      metadata: { relatedId: eventId, from: "requested", to: "cancelled" },
    });
  });

  test.each([
    ["active", { status: "active", activatedAt: new Date() }],
    ["paid", { status: "paid", paidAt: new Date() }],
    ["deactivated", { status: "deactivated", activatedAt: new Date(), closedAt: new Date() }],
  ])("keeps a draft whose option was %s: the deal is a record", async (_name, values) => {
    const eventId = await draft();
    await requestOption(eventId, values);
    expect(await deleteDraftAction({ eventId }, "fr")).toMatchObject({
      ok: false,
      error: { code: "DRAFT_HAS_OPTION" },
    });
    expect(await exists(eventId)).toBe(true);
  });

  test.each(["submitted", "published", "rejected", "cancelled"] as const)(
    "refuses a %s event",
    async (status) => {
      const eventId = await completeDraft();
      await database.db.update(events).set({ status }).where(eq(events.id, eventId));
      expect(await deleteDraftAction({ eventId }, "fr")).toMatchObject({
        ok: false,
        error: { code: "INVALID_TRANSITION" },
      });
      expect(await exists(eventId)).toBe(true);
    },
  );

  test("refuses another organizer's draft", async () => {
    const eventId = await draft();
    const stranger = await createOrganizer(database.db);
    state.actor.userId = stranger.ownerUserId;
    expect(await deleteDraftAction({ eventId }, "fr")).toMatchObject({ ok: false });
    expect(await exists(eventId)).toBe(true);
  });
});

test("platform-added events are not edited from the organizer editor", async () => {
  const admin = await createUser(database.db, { role: "admin" });
  const seeded = await createEvent(database.db, { createdBy: admin.id });
  expect(await save(basics(seeded.id))).toMatchObject({ ok: false, error: { code: "FORBIDDEN" } });
});

test("saving an event keeps inactive taxonomy already assigned to it", async () => {
  const eventId = await draft();
  expect(await save(basics(eventId))).toMatchObject({ ok: true });
  expect(await save(schedule(eventId))).toMatchObject({ ok: true });
  await database.db
    .update(domains)
    .set({ isActive: false })
    .where(eq(domains.id, taxonomy.domainId));
  await database.db
    .update(eventTypes)
    .set({ isActive: false })
    .where(eq(eventTypes.id, taxonomy.eventTypeId));
  await database.db.update(cities).set({ isActive: false }).where(eq(cities.id, taxonomy.cityId));

  expect(await save({ ...basics(eventId), domainId: "", eventTypeId: "" })).toMatchObject({
    ok: true,
  });
  expect(await save(schedule(eventId, { cityId: "" }))).toMatchObject({ ok: true });
  const [saved] = await database.db.select().from(events).where(eq(events.id, eventId));
  expect(saved).toMatchObject(taxonomy);

  const other = await draft();
  expect(await save(basics(other))).toMatchObject({
    ok: false,
    error: { code: "VALIDATION_FAILED" },
  });
  expect(await save(schedule(other))).toMatchObject({
    ok: false,
    error: { code: "VALIDATION_FAILED" },
  });
});
