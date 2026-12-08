import { eq } from "drizzle-orm";
import type * as SessionModule from "@/lib/authz/session";
import { afterAll, beforeEach, describe, expect, inject, test, vi } from "vitest";

import { emailOutbox } from "@/db/schema/email";
import type { events } from "@/db/schema/events";
import { registrations } from "@/db/schema/registrations";
import { sponsorInquiries } from "@/db/schema/sponsor-inquiries";
import { PRIVACY_POLICY_VERSION, SPONSOR_INQUIRIES } from "@/lib/config";

import { createTestDatabase } from "../helpers/db";
import { createEvent, createOrganizer, createUser } from "../helpers/factories";

const state = vi.hoisted(() => {
  process.env.APP_ENV = "test";
  process.env.BETTER_AUTH_SECRET = "integration-sponsor-secret-of-32-chars!";
  process.env.AGENCY_CONTACT_EMAIL = "agence@hec.example";
  return { userId: "", human: true, ip: "198.51.100.7" };
});
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ cacheTag: () => undefined, cacheLife: () => undefined }));
vi.mock("next/headers", () => ({
  headers: async () =>
    new Headers({ cookie: "hec.session_token=fixture", "x-forwarded-for": state.ip }),
}));
vi.mock("@/lib/auth/server", () => ({ auth: {} }));
vi.mock("@/lib/auth/bot-check", () => ({ passesBotCheck: async () => state.human }));
vi.mock("@/lib/email/kick", () => ({ kickOutbox: vi.fn() }));
vi.mock("@/lib/analytics/server", () => ({ trackServer: vi.fn() }));
vi.mock("@/lib/authz/session", async (original) => ({
  ...(await original<typeof SessionModule>()),
  readSession: async () =>
    state.userId
      ? { ok: true, value: { userId: state.userId, role: "user" } }
      : { ok: false, code: "UNAUTHENTICATED" },
}));
const database = createTestDatabase(inject("databaseName"));
vi.mock("@/db", () => ({
  get db() {
    return database.db;
  },
}));
const { submitSponsorInquiryAction, updateSponsorInquiryStatusAction } =
  await import("@/features/sponsors/actions");
const { listEventInquiries, getEventInquiry, getInquirySummary } =
  await import("@/features/sponsors/queries");
const { purgeExpiredSponsorInquiries } = await import("@/features/sponsors/retention");
const { getPublishedEventBySlug } = await import("@/features/events/queries");
const { listOwnEventSummaries } = await import("@/features/events/owner-queries");

const db = database.db;
afterAll(() => database.close());

let ownerId: string;
let organizerId: string;
let ipSeq = 0;

beforeEach(async () => {
  await database.reset();
  state.userId = "";
  state.human = true;
  // A fresh client address per test: the per-address limit is tested on its own.
  state.ip = `198.51.100.${++ipSeq}`;
  const owner = await createUser(db, { email: "owner@org.example", locale: "ar" });
  const organizer = await createOrganizer(db, {
    ownerUserId: owner.id,
    contactEmail: "contact@org.example",
  });
  ownerId = owner.id;
  organizerId = organizer.id;
});

function seekingEvent(overrides: Partial<typeof events.$inferInsert> = {}) {
  return createEvent(
    db,
    {
      organizerId,
      sourceLabel: null,
      status: "published",
      seekingSponsors: true,
      sponsorContactName: "Mariem",
      sponsorContactEmail: "sponsors@org.example",
      startsAt: new Date("2027-03-01T09:00Z"),
      endsAt: new Date("2027-03-01T18:00Z"),
      ...overrides,
    },
    {
      translations: [
        { locale: "fr", title: "Forum des métiers" },
        { locale: "ar", title: "منتدى المهن" },
      ],
    },
  );
}

const inquiry = (eventId: string, overrides: Record<string, unknown> = {}) => ({
  eventId,
  name: "Aminata Diallo",
  company: "Nour Télécom",
  email: "aminata@nour.example",
  phone: "22 12 34 56",
  message: "Nous aimerions sponsoriser le forum : <b>stand</b> et visibilité.",
  website: "",
  turnstileToken: "token",
  ...overrides,
});

describe("submitting an inquiry", () => {
  test("stores sponsor data only and emails the sponsor contact (reply-to) and the sponsor", async () => {
    const event = await seekingEvent();
    const result = await submitSponsorInquiryAction(inquiry(event.id), "fr");
    expect(result).toEqual({ ok: true, data: { sent: true } });
    const [stored] = await db.select().from(sponsorInquiries);
    expect(stored).toMatchObject({
      eventId: event.id,
      company: "Nour Télécom",
      phone: "+22222123456",
      message: "Nous aimerions sponsoriser le forum : stand et visibilité.",
      status: "new",
      locale: "fr",
    });
    const mail = await db
      .select({
        to: emailOutbox.toAddress,
        template: emailOutbox.template,
        locale: emailOutbox.locale,
        payload: emailOutbox.payload,
      })
      .from(emailOutbox)
      .orderBy(emailOutbox.template);
    expect(mail).toEqual([
      {
        to: "sponsors@org.example",
        template: "sponsor-inquiry",
        // The organizer's own language, with the event title in it.
        locale: "ar",
        payload: expect.objectContaining({
          eventTitle: "منتدى المهن",
          email: "aminata@nour.example",
          inboxEventId: event.id,
        }),
      },
      {
        to: "aminata@nour.example",
        template: "sponsor-inquiry-received",
        locale: "fr",
        payload: { eventTitle: "Forum des métiers" },
      },
    ]);
  });

  test("an event added by the platform sends the inquiry to the agency, with no inbox link", async () => {
    const event = await seekingEvent({ organizerId: null, sourceLabel: "Affiche officielle" });
    expect((await submitSponsorInquiryAction(inquiry(event.id), "fr")).ok).toBe(true);
    const [notice] = await db
      .select({ to: emailOutbox.toAddress, payload: emailOutbox.payload })
      .from(emailOutbox)
      .where(eq(emailOutbox.template, "sponsor-inquiry"));
    expect(notice?.to).toBe("agence@hec.example");
    expect(notice?.payload).toMatchObject({ inboxEventId: null });
  });

  test("refused for events not seeking sponsors, unpublished or cancelled", async () => {
    const refused = [
      await seekingEvent({ seekingSponsors: false }),
      await seekingEvent({ status: "draft" }),
      await seekingEvent({ status: "submitted" }),
      await seekingEvent({ status: "cancelled" }),
      await seekingEvent({ status: "archived" }),
    ];
    for (const event of refused) {
      const result = await submitSponsorInquiryAction(inquiry(event.id), "fr");
      expect(result).toMatchObject({ ok: false, error: { code: "SPONSOR_INQUIRY_UNAVAILABLE" } });
    }
    const suspended = await createOrganizer(db, { status: "suspended" });
    const hidden = await seekingEvent({ organizerId: suspended.id });
    expect(await submitSponsorInquiryAction(inquiry(hidden.id), "fr")).toMatchObject({
      ok: false,
      error: { code: "SPONSOR_INQUIRY_UNAVAILABLE" },
    });
    expect(await db.select().from(sponsorInquiries)).toEqual([]);
    expect(await db.select().from(emailOutbox)).toEqual([]);
  });

  test("a filled honeypot looks accepted but stores and sends nothing", async () => {
    const event = await seekingEvent();
    const result = await submitSponsorInquiryAction(
      inquiry(event.id, { website: "https://spam.example" }),
      "fr",
    );
    expect(result).toEqual({ ok: true, data: { sent: true } });
    expect(await db.select().from(sponsorInquiries)).toEqual([]);
    expect(await db.select().from(emailOutbox)).toEqual([]);
  });

  test("a failed bot check, an invalid phone or a short message are refused", async () => {
    const event = await seekingEvent();
    state.human = false;
    expect(await submitSponsorInquiryAction(inquiry(event.id), "fr")).toMatchObject({
      ok: false,
      error: { code: "BOT_CHECK_FAILED" },
    });
    state.human = true;
    expect(
      await submitSponsorInquiryAction(inquiry(event.id, { phone: "12" }), "fr"),
    ).toMatchObject({ ok: false, error: { code: "VALIDATION_FAILED" } });
    expect(
      await submitSponsorInquiryAction(inquiry(event.id, { message: "Trop court" }), "fr"),
    ).toMatchObject({ ok: false, error: { code: "VALIDATION_FAILED" } });
    expect(await db.select().from(sponsorInquiries)).toEqual([]);
  });

  test("the per-email limit holds under concurrent submissions", async () => {
    const event = await seekingEvent();
    const attempts = SPONSOR_INQUIRIES.perEmailPerDay + 3;
    // Distinct addresses: only the per-email limit applies.
    const results = await Promise.all(
      Array.from({ length: attempts }, async (_, index) => {
        state.ip = `203.0.113.${index + 1}`;
        return submitSponsorInquiryAction(inquiry(event.id), "fr");
      }),
    );
    expect(results.filter((result) => result.ok)).toHaveLength(SPONSOR_INQUIRIES.perEmailPerDay);
    expect(
      results.filter((result) => !result.ok && result.error.code === "RATE_LIMITED"),
    ).toHaveLength(3);
    expect(await db.select().from(sponsorInquiries)).toHaveLength(SPONSOR_INQUIRIES.perEmailPerDay);
  });

  test("the per-address limit holds under concurrent submissions", async () => {
    const event = await seekingEvent();
    state.ip = "192.0.2.50";
    const attempts = SPONSOR_INQUIRIES.perIpPerDay + 4;
    const results = await Promise.all(
      Array.from({ length: attempts }, (_, index) =>
        submitSponsorInquiryAction(inquiry(event.id, { email: `s${index}@nour.example` }), "fr"),
      ),
    );
    expect(results.filter((result) => result.ok)).toHaveLength(SPONSOR_INQUIRIES.perIpPerDay);
    expect(await db.select().from(sponsorInquiries)).toHaveLength(SPONSOR_INQUIRIES.perIpPerDay);
  });
});

describe("the organizer's inbox", () => {
  async function seedInquiry(eventId: string, company = "Nour Télécom") {
    const [row] = await db
      .insert(sponsorInquiries)
      .values({
        eventId,
        name: "Aminata",
        company,
        email: "aminata@nour.example",
        message: "Nous aimerions sponsoriser cet événement.",
        locale: "fr",
      })
      .returning({ id: sponsorInquiries.id });
    if (!row) throw new Error("not inserted");
    return row.id;
  }

  test("the workspace sidebar offers the inbox while seeking sponsors or once one arrived", async () => {
    const seeking = await seekingEvent();
    const received = await seekingEvent({ seekingSponsors: false });
    const none = await seekingEvent({ seekingSponsors: false });
    await seedInquiry(received.id);

    state.userId = ownerId;
    const summaries = await listOwnEventSummaries(organizerId, "fr");
    const inbox = Object.fromEntries(summaries.map((event) => [event.id, event.sponsorInbox]));
    expect(inbox).toEqual({ [seeking.id]: true, [received.id]: true, [none.id]: false });
  });

  test("an organizer sees only inquiries for their own events", async () => {
    const own = await seekingEvent();
    const other = await createOrganizer(db);
    const foreign = await seekingEvent({ organizerId: other.id });
    const ownInquiry = await seedInquiry(own.id, "Own");
    const foreignInquiry = await seedInquiry(foreign.id, "Foreign");

    state.userId = ownerId;
    const inbox = await listEventInquiries(own.id, "fr");
    expect(inbox?.items.map((item) => item.company)).toEqual(["Own"]);
    expect(await listEventInquiries(foreign.id, "fr")).toBeNull();
    expect(await getEventInquiry(foreign.id, foreignInquiry, "fr")).toBeNull();
    // An inquiry id from another event is not found through this event.
    expect(await getEventInquiry(own.id, foreignInquiry, "fr")).toBeNull();
    expect(await getInquirySummary(foreign.id)).toBeNull();
    expect(
      await updateSponsorInquiryStatusAction(
        { inquiryId: foreignInquiry, status: "archived" },
        "fr",
      ),
    ).toMatchObject({ ok: false, error: { code: "FORBIDDEN" } });

    state.userId = "";
    expect(await listEventInquiries(own.id, "fr")).toBeNull();
    expect(
      await updateSponsorInquiryStatusAction({ inquiryId: ownInquiry, status: "read" }, "fr"),
    ).toMatchObject({ ok: false });
  });

  test("opening marks a new inquiry read; the organizer changes its status; the badge counts new ones", async () => {
    const event = await seekingEvent();
    const first = await seedInquiry(event.id, "First");
    await seedInquiry(event.id, "Second");
    state.userId = ownerId;
    expect(await getInquirySummary(event.id)).toEqual({
      seekingSponsors: true,
      total: 2,
      unread: 2,
    });
    const opened = await getEventInquiry(event.id, first, "fr");
    expect(opened?.inquiry.status).toBe("read");
    expect(opened?.event.title).toBe("Forum des métiers");
    expect(await getInquirySummary(event.id)).toMatchObject({ unread: 1 });
    expect(
      await updateSponsorInquiryStatusAction({ inquiryId: first, status: "replied" }, "fr"),
    ).toEqual({ ok: true, data: { status: "replied" } });
    const [row] = await db
      .select({ status: sponsorInquiries.status })
      .from(sponsorInquiries)
      .where(eq(sponsorInquiries.id, first));
    expect(row?.status).toBe("replied");
  });

  test("the inbox reads no registration data", async () => {
    const event = await seekingEvent();
    const participant = await createUser(db, { email: "participant@person.example" });
    await db.insert(registrations).values({
      eventId: event.id,
      userId: participant.id,
      sharedProfile: {
        first_name: "Participant",
        last_name: "Fixture",
        email: "participant@person.example",
      },
      consentPolicyVersion: PRIVACY_POLICY_VERSION,
      consentedAt: new Date(),
      cardToken: "sponsor-token-xxxxxxxxx",
      qrNonce: "REF-0001",
    });
    await seedInquiry(event.id);
    state.userId = ownerId;
    const inbox = await listEventInquiries(event.id, "fr");
    const detail = await getEventInquiry(event.id, inbox?.items[0]?.id ?? "", "fr");
    const serialized = JSON.stringify([inbox, detail]);
    expect(serialized).not.toContain("participant@person.example");
    expect(serialized).not.toContain("REF-0001");
  });
});

test("the public event read never carries the sponsor contact email", async () => {
  const event = await seekingEvent();
  const read = await getPublishedEventBySlug(event.slug, "fr");
  expect(read?.sponsorContactName).toBe("Mariem");
  expect(JSON.stringify(read)).not.toContain("sponsors@org.example");
});

test("inquiries are deleted 12 months after their event ends", async () => {
  const ended = await seekingEvent({
    startsAt: new Date("2025-01-10T09:00Z"),
    endsAt: new Date("2025-01-10T18:00Z"),
  });
  const recent = await seekingEvent({
    startsAt: new Date("2025-06-10T09:00Z"),
    endsAt: new Date("2025-06-10T18:00Z"),
  });
  for (const eventId of [ended.id, recent.id])
    await db.insert(sponsorInquiries).values({
      eventId,
      name: "A",
      company: "B",
      email: "a@b.example",
      message: "Nous aimerions sponsoriser cet événement.",
      locale: "fr",
    });
  const result = await purgeExpiredSponsorInquiries(db, new Date("2026-02-01T00:00Z"));
  expect(result).toEqual({ deleted: 1 });
  const left = await db.select({ eventId: sponsorInquiries.eventId }).from(sponsorInquiries);
  expect(left).toEqual([{ eventId: recent.id }]);
});
