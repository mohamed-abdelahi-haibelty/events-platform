import { randomBytes } from "node:crypto";

import { eq } from "drizzle-orm";
import type * as AuditModule from "@/lib/audit";
import type * as OutboxModule from "@/lib/email/outbox";
import type * as SessionModule from "@/lib/authz/session";
import { afterAll, beforeEach, describe, expect, inject, test, vi } from "vitest";
import { createTestDatabase } from "../helpers/db";
import { createEvent, createOrganizer, createUser } from "../helpers/factories";
import { auditLog } from "@/db/schema/audit";
import { emailOutbox } from "@/db/schema/email";
import { events } from "@/db/schema/events";
import { organizers } from "@/db/schema/organizers";
import { registrations } from "@/db/schema/registrations";
import type { ListQuery } from "@/features/events/lib/calendar-filters";

type Caller = { kind: "anonymous" } | { kind: "user" | "admin"; userId: string };
const state = vi.hoisted(() => {
  process.env.APP_ENV = "test";
  process.env.BETTER_AUTH_SECRET = "integration-moderation-secret-of-32-chars!";
  return { caller: { kind: "anonymous" } as Caller, failEnqueue: false, failAudit: false };
});
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ cookie: "hec.session_token=fixture" }),
}));
vi.mock("next/cache", () => ({ updateTag: vi.fn(), cacheTag: vi.fn(), cacheLife: vi.fn() }));
vi.mock("@/lib/auth/server", () => ({ auth: {} }));
// The router's navigation module needs a Next runtime; only the event path is built here.
vi.mock("@/lib/i18n/navigation", () => ({
  getPathname: ({ locale, href }: { locale: string; href: { params: { slug: string } } }) =>
    `/${locale}/events/${href.params.slug}`,
}));
vi.mock("@/lib/email/kick", () => ({ kickOutbox: vi.fn() }));
vi.mock("@/lib/email/outbox", async (original) => {
  const actual = await original<typeof OutboxModule>();
  return {
    ...actual,
    enqueue: (async (...args: Parameters<typeof actual.enqueue>) => {
      if (state.failEnqueue) throw new Error("Outbox unavailable");
      return actual.enqueue(...args);
    }) as typeof actual.enqueue,
  };
});
// Fails after the status update of the same transaction, to prove both roll back.
vi.mock("@/lib/audit", async (original) => {
  const actual = await original<typeof AuditModule>();
  return {
    writeAudit: (async (...args: Parameters<typeof actual.writeAudit>) => {
      if (state.failAudit) throw new Error("Audit unavailable");
      return actual.writeAudit(...args);
    }) as typeof actual.writeAudit,
  };
});
vi.mock("@/lib/authz/session", async (original) => ({
  ...(await original<typeof SessionModule>()),
  readSession: async () =>
    state.caller.kind === "anonymous"
      ? { ok: false, code: "UNAUTHENTICATED" }
      : { ok: true, value: { userId: state.caller.userId, role: state.caller.kind } },
}));
const database = createTestDatabase(inject("databaseName"));
vi.mock("@/db", () => ({
  get db() {
    return database.db;
  },
}));

const { decideEventAction } = await import("@/features/events/moderation-actions");
const { listModerationQueue, countModerationTabs, getEventForModeration, listEventTimeline } =
  await import("@/features/events/moderation-queries");
const { getPublishedEventBySlug, listPublishedEvents } = await import("@/features/events/queries");
const { parseModerationQueueParams } = await import("@/features/events/lib/moderation-queue");
const { updateTag } = await import("next/cache");

const ALL: ListQuery = {
  search: null,
  domainIds: [],
  typeIds: [],
  cityIds: [],
  excludedCityIds: [],
  from: null,
  to: null,
  sponsors: false,
  past: false,
};
const DAY = 86_400_000;
const inDays = (days: number) => new Date(Date.now() + days * DAY);
const decide = (input: Record<string, unknown>) => decideEventAction(input, "fr");
const checks = { checkOrganizer: true, checkDate: true, checkVenue: true };
const REASON = "Le lieu indiqué n'existe pas, merci de préciser l'adresse.";

let admin: Awaited<ReturnType<typeof createUser>>;
let owner: Awaited<ReturnType<typeof createUser>>;
let organizer: Awaited<ReturnType<typeof createOrganizer>>;

beforeEach(async () => {
  await database.reset();
  vi.mocked(updateTag).mockClear();
  state.failEnqueue = false;
  state.failAudit = false;
  admin = await createUser(database.db, { role: "admin", name: "Admin Exemple" });
  owner = await createUser(database.db, { name: "Owner", locale: "ar" });
  organizer = await createOrganizer(database.db, { ownerUserId: owner.id, name: "Comedy Pod" });
  state.caller = { kind: "admin", userId: admin.id };
});
afterAll(() => database.close());

async function submitted(
  title = "English Night",
  overrides: Partial<typeof events.$inferInsert> = {},
) {
  const startsAt = overrides.startsAt ?? inDays(10);
  return createEvent(
    database.db,
    {
      organizerId: organizer.id,
      createdBy: owner.id,
      sourceLabel: null,
      status: "submitted",
      submittedAt: new Date(),
      slug: `${title.toLowerCase().replaceAll(" ", "-")}-a1b2c3d4`,
      venueName: "Mukhraj 8",
      startsAt,
      endsAt: new Date(startsAt.getTime() + 3 * 3_600_000),
      ...overrides,
    },
    {
      translations: [
        { locale: "fr", title, summary: "Stand-up en anglais." },
        { locale: "ar", title: `${title} (ar)` },
      ],
    },
  );
}
const row = async (id: string) =>
  (await database.db.select().from(events).where(eq(events.id, id)))[0];
const audits = () => database.db.select().from(auditLog);
const publicTitles = async () =>
  (await listPublishedEvents(ALL, null, "fr")).items.map((item) => item.title);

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

describe("authorization and validation", () => {
  test("only an administrator can decide or read the moderation queue", async () => {
    const event = await submitted();
    const participant = await createUser(database.db);
    for (const caller of [
      { kind: "anonymous" },
      { kind: "user", userId: participant.id },
      { kind: "user", userId: owner.id },
    ] as Caller[]) {
      state.caller = caller;
      const publish = await decide({ eventId: event.id, decision: "publish", ...checks });
      const returned = await decide({ eventId: event.id, decision: "return", reason: REASON });
      for (const result of [publish, returned])
        expect(result).toMatchObject({
          ok: false,
          error: { code: caller.kind === "anonymous" ? "UNAUTHENTICATED" : "FORBIDDEN" },
        });
      await expect(listModerationQueue(parseModerationQueueParams({}), "fr")).rejects.toThrow();
      await expect(getEventForModeration(event.id)).rejects.toThrow();
    }
    expect((await row(event.id))?.status).toBe("submitted");
    expect(await audits()).toEqual([]);
  });

  test("returning needs a reason, publishing needs the three checks; nothing is written", async () => {
    const event = await submitted();
    expect(await decide({ eventId: event.id, decision: "return", reason: "  " })).toMatchObject({
      ok: false,
      error: { code: "VALIDATION_FAILED", fields: { reason: expect.anything() } },
    });
    expect(
      await decide({ eventId: event.id, decision: "publish", ...checks, checkVenue: false }),
    ).toMatchObject({
      ok: false,
      error: { code: "VALIDATION_FAILED", fields: { checkVenue: expect.anything() } },
    });
    expect((await row(event.id))?.status).toBe("submitted");
    expect(await audits()).toEqual([]);
    expect(await database.db.select().from(emailOutbox)).toEqual([]);
  });

  test("decisions that do not apply to the current status change nothing", async () => {
    const draft = await submitted("Brouillon", { status: "draft", submittedAt: null });
    expect(await decide({ eventId: draft.id, decision: "publish", ...checks })).toMatchObject({
      ok: false,
      error: { code: "INVALID_TRANSITION" },
    });
    const event = await submitted();
    expect(await decide({ eventId: event.id, decision: "confirm" })).toMatchObject({
      ok: false,
      error: { code: "INVALID_TRANSITION" },
    });
    expect(await audits()).toEqual([]);
  });

  test("an event of an organizer that is no longer approved cannot be published", async () => {
    const event = await submitted();
    await database.db
      .update(organizers)
      .set({ status: "suspended" })
      .where(eq(organizers.id, organizer.id));
    expect(await decide({ eventId: event.id, decision: "publish", ...checks })).toMatchObject({
      ok: false,
      error: { code: "ORGANIZER_NOT_APPROVED" },
    });
    expect((await row(event.id))?.status).toBe("submitted");
  });
});

describe("publication", () => {
  test("publish makes the event public, emails the organizer and refreshes every public tag", async () => {
    const event = await submitted();
    expect(await publicTitles()).toEqual([]);
    expect(await getPublishedEventBySlug(event.slug, "fr")).toBeNull();

    expect(await decide({ eventId: event.id, decision: "publish", ...checks })).toEqual({
      ok: true,
      data: { eventId: event.id, status: "published" },
    });
    const published = await row(event.id);
    expect(published).toMatchObject({ status: "published", moderationReason: null });
    expect(published?.publishedAt).toBeInstanceOf(Date);
    expect(await publicTitles()).toEqual(["English Night"]);
    expect(await getPublishedEventBySlug(event.slug, "fr")).toMatchObject({ id: event.id });

    expect(await audits()).toEqual([
      expect.objectContaining({
        actorId: admin.id,
        actorRole: "admin",
        action: "event.published",
        entityType: "event",
        entityId: event.id,
      }),
    ]);
    // In the organizer's language, with the public link and share buttons.
    const [email] = await database.db.select().from(emailOutbox);
    expect(email).toMatchObject({
      toAddress: owner.email,
      template: "event-published",
      locale: "ar",
      payload: {
        eventTitle: "English Night (ar)",
        eventUrl: `http://localhost:3000/ar/events/${event.slug}`,
        share: { whatsapp: expect.stringContaining("https://wa.me/") },
      },
    });
    expect(vi.mocked(updateTag).mock.calls.flat()).toEqual(
      expect.arrayContaining([`event:${event.id}`, `event-slug:${event.slug}`, "events:list"]),
    );
  });

  test("publish sets published_at once; the slug never changes afterwards", async () => {
    const event = await submitted();
    await decide({ eventId: event.id, decision: "publish", ...checks });
    const first = await row(event.id);
    await decide({ eventId: event.id, decision: "unpublish", reason: REASON });
    const archived = await row(event.id);
    expect(archived?.status).toBe("archived");
    expect(archived?.publishedAt).toEqual(first?.publishedAt);
    expect(archived?.slug).toBe(event.slug);
    await expect(
      database.db.update(events).set({ slug: "autre-adresse" }).where(eq(events.id, event.id)),
    ).rejects.toThrow();
  });

  test("after unpublishing or returning, the event is no longer public", async () => {
    const kept = await submitted("Benchmark Live");
    const removed = await submitted("Prison Island");
    const returned = await submitted("Comedy Club");
    for (const event of [kept, removed])
      await decide({ eventId: event.id, decision: "publish", ...checks });
    expect((await publicTitles()).sort()).toEqual(["Benchmark Live", "Prison Island"]);

    expect(
      await decide({ eventId: removed.id, decision: "unpublish", reason: REASON }),
    ).toMatchObject({ ok: true, data: { status: "archived" } });
    expect(
      await decide({ eventId: returned.id, decision: "return", reason: REASON }),
    ).toMatchObject({ ok: true, data: { status: "rejected" } });
    expect(await publicTitles()).toEqual(["Benchmark Live"]);
    expect(await getPublishedEventBySlug(removed.slug, "fr")).toBeNull();
    expect(await getPublishedEventBySlug(returned.slug, "fr")).toBeNull();
    expect(vi.mocked(updateTag).mock.calls.flat()).toEqual(
      expect.arrayContaining([`event:${removed.id}`, `event-slug:${returned.slug}`]),
    );
  });

  test("an administrator's cancellation keeps the page public as cancelled, with the reason", async () => {
    const event = await submitted();
    await decide({ eventId: event.id, decision: "publish", ...checks });
    const registrationId = await addRegistrant(event.id);
    expect(await decide({ eventId: event.id, decision: "cancel", reason: REASON })).toMatchObject({
      ok: true,
      data: { status: "cancelled" },
    });
    expect(await row(event.id)).toMatchObject({ status: "cancelled", moderationReason: REASON });
    // The registrant is told once.
    const notices = await database.db
      .select({ dedupeKey: emailOutbox.dedupeKey })
      .from(emailOutbox)
      .where(eq(emailOutbox.template, "event-cancelled"));
    expect(notices).toEqual([{ dedupeKey: `event-cancelled:${registrationId}` }]);
    expect(await getPublishedEventBySlug(event.slug, "fr")).toMatchObject({ status: "cancelled" });
    expect(await publicTitles()).toEqual([]);
  });
});

describe("return", () => {
  test("return keeps the reason for the organizer, audits it, emails it, and allows a resubmission", async () => {
    const event = await submitted();
    await decide({ eventId: event.id, decision: "return", reason: REASON });
    expect(await row(event.id)).toMatchObject({ status: "rejected", moderationReason: REASON });
    expect(await audits()).toEqual([
      expect.objectContaining({ action: "event.returned", metadata: { reason: REASON } }),
    ]);
    expect(await database.db.select().from(emailOutbox)).toEqual([
      expect.objectContaining({
        template: "event-returned",
        payload: { eventId: event.id, eventTitle: "English Night (ar)", reason: REASON },
      }),
    ]);
    const timeline = await listEventTimeline(event.id);
    expect(timeline).toEqual([
      expect.objectContaining({
        action: "event.returned",
        reason: REASON,
        actorName: "Admin Exemple",
      }),
    ]);
  });
});

describe("audit in the same transaction", () => {
  test("a failure after the status update rolls back the status and the audit row", async () => {
    const event = await submitted();
    state.failEnqueue = true;
    expect(await decide({ eventId: event.id, decision: "publish", ...checks })).toMatchObject({
      ok: false,
      error: { code: "UNEXPECTED" },
    });
    expect(await row(event.id)).toMatchObject({ status: "submitted", publishedAt: null });
    expect(await audits()).toEqual([]);

    state.failEnqueue = false;
    await decide({ eventId: event.id, decision: "publish", ...checks });
    state.failAudit = true;
    expect(
      await decide({ eventId: event.id, decision: "unpublish", reason: REASON }),
    ).toMatchObject({ ok: false });
    expect((await row(event.id))?.status).toBe("published");
    expect((await audits()).map((entry) => entry.action)).toEqual(["event.published"]);
  });
});

describe("queue and re-check", () => {
  test("the review tab lists submissions oldest first, then changed published events; title search", async () => {
    const older = await submitted("Prison Island", { submittedAt: inDays(-3) });
    const newer = await submitted("English Night", { submittedAt: inDays(-1) });
    const changed = await submitted("Benchmark Live", {
      status: "published",
      submittedAt: inDays(-9),
      recheckRequestedAt: inDays(-2),
    });
    await submitted("Calme", { status: "published", submittedAt: inDays(-9) });
    await submitted("Retour", { status: "rejected" });

    const review = await listModerationQueue(parseModerationQueueParams({}), "fr");
    expect(review.rows.map((entry) => entry.id)).toEqual([older.id, changed.id, newer.id]);
    expect(review.rows[1]).toMatchObject({ status: "published", organizerName: "Comedy Pod" });
    expect(await countModerationTabs()).toEqual({
      review: 3,
      published: 2,
      rejected: 1,
      cancelled: 0,
      archived: 0,
    });
    const search = await listModerationQueue(
      parseModerationQueueParams({ tab: "published", q: "bench" }),
      "fr",
    );
    expect(search.rows.map((entry) => entry.title)).toEqual(["Benchmark Live"]);
  });

  test("the review tab can put the soonest start first, with each row's waiting time", async () => {
    const later = await submitted("Festival", { submittedAt: inDays(-3), startsAt: inDays(30) });
    const soon = await submitted("Concert", { submittedAt: inDays(-1), startsAt: inDays(1) });
    const first = await listModerationQueue(parseModerationQueueParams({ sort: "soonest" }), "fr");
    expect(first.rows.map((entry) => entry.id)).toEqual([soon.id, later.id]);
    // The waiting time stays the moment the event entered the queue, whatever the order.
    expect(first.rows[0]?.waitingSince.getTime()).toBe(
      (await row(soon.id))?.submittedAt?.getTime(),
    );
  });

  test("confirming a re-check keeps the event published and leaves the review tab", async () => {
    const event = await submitted("Benchmark Live", {
      status: "published",
      recheckRequestedAt: new Date(),
    });
    expect(await decide({ eventId: event.id, decision: "confirm", reason: "" })).toMatchObject({
      ok: true,
      data: { status: "published" },
    });
    expect(await row(event.id)).toMatchObject({ status: "published", recheckRequestedAt: null });
    expect((await audits()).map((entry) => entry.action)).toEqual(["event.recheck_confirmed"]);
    expect((await listModerationQueue(parseModerationQueueParams({}), "fr")).rows).toEqual([]);
    expect(await database.db.select().from(emailOutbox)).toEqual([]);
  });

  test("the review read has the whole event and its organizer's verification status", async () => {
    const event = await submitted();
    expect(await getEventForModeration(event.id)).toMatchObject({
      id: event.id,
      status: "submitted",
      venueName: "Mukhraj 8",
      translations: expect.arrayContaining([expect.objectContaining({ title: "English Night" })]),
      organizer: { id: organizer.id, name: "Comedy Pod", status: "approved" },
    });
    expect(await getEventForModeration("not-a-uuid")).toBeNull();
  });
});
