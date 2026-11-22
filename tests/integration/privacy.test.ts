import { eq, sql } from "drizzle-orm";
import { v7 } from "uuid";
import { afterAll, beforeEach, describe, expect, inject, test, vi } from "vitest";
import type * as SessionModule from "@/lib/authz/session";

import { auditLog } from "@/db/schema/audit";
import { checkIns } from "@/db/schema/checkins";
import { dataRequests } from "@/db/schema/data-requests";
import { eventDays, events } from "@/db/schema/events";
import { registrations } from "@/db/schema/registrations";
import { userInterests } from "@/db/schema/user-interests";
import { domains } from "@/db/schema/taxonomy";
import { PRIVACY_POLICY_VERSION } from "@/lib/config";

import { createTestDatabase } from "../helpers/db";
import { createEvent, createOrganizer, createUser } from "../helpers/factories";

const state = vi.hoisted(() => {
  process.env.APP_ENV = "test";
  process.env.BETTER_AUTH_SECRET = "integration-privacy-secret-32-chars!!";
  return {
    userId: "",
    role: "user" as "user" | "admin",
    codeOk: true,
    cookies: new Map<string, string>(),
  };
});
vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({
  connection: async () => undefined,
  after: (task: () => unknown) => task(),
}));
vi.mock("next/cache", () => ({ updateTag: vi.fn(), revalidateTag: vi.fn(), refresh: vi.fn() }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ cookie: "hec.session_token=fixture" }),
  cookies: async () => ({
    get: (name: string) => {
      const value = state.cookies.get(name);
      return value === undefined ? undefined : { name, value };
    },
    set: (name: string, value: string) => void state.cookies.set(name, value),
    delete: (name: string) => void state.cookies.delete(name),
  }),
}));
vi.mock("next-intl/server", () => ({
  getTranslations: async () => (key: string) => `[${key}]`,
}));
vi.mock("@/lib/i18n/navigation", () => ({ getPathname: () => "/" }));
vi.mock("@/lib/auth/server", () => ({ auth: { api: { signOut: vi.fn(async () => ({})) } } }));
vi.mock("@/lib/email/kick", () => ({ kickOutbox: vi.fn() }));
vi.mock("@/lib/analytics/server", () => ({ trackServer: vi.fn() }));
vi.mock("@/features/privacy/fresh-code", () => ({
  sendFreshCode: async () => ({ ok: true, value: undefined }),
  checkFreshCode: async () =>
    state.codeOk ? { ok: true, value: undefined } : { ok: false, code: "CODE_INVALID" },
}));
vi.mock("@/lib/authz/session", async (original) => ({
  ...(await original<typeof SessionModule>()),
  readSession: async () =>
    state.userId
      ? { ok: true, value: { userId: state.userId, role: state.role } }
      : { ok: false, code: "UNAUTHENTICATED" },
}));
const database = createTestDatabase(inject("databaseName"));
vi.mock("@/db", () => ({
  get db() {
    return database.db;
  },
}));

const { confirmDataDownloadAction } = await import("@/features/privacy/actions");
const { openDataExport } = await import("@/features/privacy/export");
const { DOWNLOAD_PROOF_COOKIE, signDownloadProof } =
  await import("@/features/privacy/lib/download-proof");

const db = database.db;
const as = (userId: string, role: "user" | "admin" = "user") =>
  Object.assign(state, { userId, role });
afterAll(() => database.close());

const PERSON = {
  firstName: "Aminata",
  lastName: "Sowkane",
  email: "aminata.sowkane@example.test",
  phone: "+22236001122",
};

let seq = 0;
let personId: string;
let otherId: string;
let ownerId: string;
let organizerId: string;
let pastEventId: string;
let futureEventId: string;

async function register(
  eventId: string,
  userId: string,
  overrides: Partial<typeof registrations.$inferInsert> = {},
) {
  seq += 1;
  const [row] = await db
    .insert(registrations)
    .values({
      eventId,
      userId,
      sharedProfile: { first_name: "Fixture", last_name: "Person" },
      consentPolicyVersion: PRIVACY_POLICY_VERSION,
      consentedAt: new Date("2026-09-01T10:00Z"),
      cardToken: `privacy-token-${seq}`.padEnd(22, "x").slice(0, 22),
      qrNonce: `nonce-${seq}`,
      createdBy: userId,
      ...overrides,
    })
    .returning();
  if (!row) throw new Error("registration not inserted");
  await db
    .update(events)
    .set({ registeredCount: sql`${events.registeredCount} + 1` })
    .where(eq(events.id, eventId));
  return row;
}

async function checkIn(registrationId: string, eventId: string) {
  const [day] = await db
    .select({ id: eventDays.id })
    .from(eventDays)
    .where(eq(eventDays.eventId, eventId))
    .limit(1);
  if (!day) throw new Error("missing day");
  await db.insert(checkIns).values({
    registrationId,
    eventDayId: day.id,
    method: "manual",
    checkedInBy: ownerId,
    checkedInAt: new Date("2026-10-01T11:00Z"),
    clientUuid: v7(),
  });
}

beforeEach(async () => {
  await database.reset();
  state.cookies.clear();
  Object.assign(state, { userId: "", role: "user", codeOk: true });
  personId = (
    await createUser(db, {
      name: `${PERSON.firstName} ${PERSON.lastName}`,
      email: PERSON.email,
      firstName: PERSON.firstName,
      lastName: PERSON.lastName,
      phone: PERSON.phone,
      birthDate: "1999-04-02",
      profileCompletedAt: new Date("2026-08-01T00:00Z"),
    })
  ).id;
  otherId = (await createUser(db, { name: "Other Person", email: "other@example.test" })).id;
  const organizer = await createOrganizer(db);
  ownerId = organizer.ownerUserId;
  organizerId = organizer.id;
  pastEventId = (
    await createEvent(db, {
      organizerId,
      status: "published",
      startsAt: new Date("2026-10-01T10:00Z"),
      endsAt: new Date("2026-10-01T18:00Z"),
    })
  ).id;
  futureEventId = (
    await createEvent(db, {
      organizerId,
      status: "published",
      ctaMode: "register",
      startsAt: new Date("2027-01-10T10:00Z"),
      endsAt: new Date("2027-01-10T18:00Z"),
    })
  ).id;
  const shared = {
    first_name: PERSON.firstName,
    last_name: PERSON.lastName,
    email: PERSON.email,
    phone: PERSON.phone,
  };
  const past = await register(pastEventId, personId, { sharedProfile: shared });
  await checkIn(past.id, pastEventId);
  await register(futureEventId, personId, { sharedProfile: shared });
  await register(pastEventId, otherId, {
    sharedProfile: { first_name: "Other", last_name: "Person" },
  });
  const [domain] = await db
    .insert(domains)
    .values({ slug: "culture", nameFr: "Culture", nameAr: "ثقافة", nameEn: "Culture" })
    .onConflictDoUpdate({ target: domains.slug, set: { isActive: true } })
    .returning({ id: domains.id });
  if (!domain) throw new Error("domain not inserted");
  await db.insert(userInterests).values({ userId: personId, domainId: domain.id });
});

async function readStream(stream: ReadableStream<Uint8Array>) {
  return new Response(stream).text();
}

describe("data download", () => {
  test("a wrong code is refused and records nothing", async () => {
    as(personId);
    state.codeOk = false;
    const refused = await confirmDataDownloadAction({ code: "000000" }, "fr");
    expect(refused).toMatchObject({ ok: false, error: { code: "CODE_INVALID" } });
    expect(state.cookies.size).toBe(0);
    expect(await db.select().from(dataRequests)).toEqual([]);
  });

  test("a fresh code opens the download and records a closed access request, audited", async () => {
    as(personId);
    const confirmed = await confirmDataDownloadAction({ code: "123456" }, "fr");
    expect(confirmed.ok).toBe(true);
    expect(state.cookies.get(DOWNLOAD_PROOF_COOKIE)).toBeTruthy();
    const [request] = await db.select().from(dataRequests);
    expect(request).toMatchObject({ userId: personId, kind: "access", status: "closed" });
    expect(request?.closedAt).toBeTruthy();
    const audits = await db
      .select({ action: auditLog.action, actorId: auditLog.actorId })
      .from(auditLog)
      .where(eq(auditLog.entityId, request?.id ?? ""));
    expect(audits).toEqual([{ action: "data_request.downloaded", actorId: personId }]);
  });

  test("without a fresh code, or with another account's proof, the download is refused", async () => {
    as(personId);
    expect(await openDataExport("json")).toEqual({ ok: false, code: "FRESH_CODE_REQUIRED" });
    const secret = process.env.BETTER_AUTH_SECRET ?? "";
    state.cookies.set(DOWNLOAD_PROOF_COOKIE, signDownloadProof(otherId, new Date(), 600, secret));
    expect(await openDataExport("json")).toEqual({ ok: false, code: "FRESH_CODE_REQUIRED" });
    state.cookies.set(
      DOWNLOAD_PROOF_COOKIE,
      signDownloadProof(personId, new Date(Date.now() - 601_000), 600, secret),
    );
    expect(await openDataExport("json")).toEqual({ ok: false, code: "FRESH_CODE_REQUIRED" });
    as("");
    expect(await openDataExport("json")).toEqual({ ok: false, code: "UNAUTHENTICATED" });
  });

  test("the JSON holds the caller's data only: profile, interests, registrations, requests", async () => {
    as(personId);
    await confirmDataDownloadAction({ code: "123456" }, "fr");
    const opened = await openDataExport("json");
    if (!opened.ok) throw new Error(opened.code);
    const data = JSON.parse(await readStream(opened.value));
    expect(data.profile).toMatchObject({
      email: PERSON.email,
      firstName: PERSON.firstName,
      phone: PERSON.phone,
      birthDate: "1999-04-02",
    });
    expect(data.interests).toHaveLength(1);
    expect(data.requests).toEqual([expect.objectContaining({ kind: "access", status: "closed" })]);
    expect(data.registrations).toHaveLength(2);
    expect(data.registrations[0]).toMatchObject({
      status: "confirmed",
      consent: { policyVersion: PRIVACY_POLICY_VERSION },
      sharedWithOrganizer: { first_name: PERSON.firstName, email: PERSON.email },
      attendance: [expect.objectContaining({ method: "manual" })],
    });
    const text = JSON.stringify(data);
    expect(text).not.toContain("Other");
    expect(text).not.toContain("other@example.test");
  });

  test("the HTML summary is a standalone page with the same person's data", async () => {
    as(personId);
    await confirmDataDownloadAction({ code: "123456" }, "fr");
    const opened = await openDataExport("html");
    if (!opened.ok) throw new Error(opened.code);
    const html = await readStream(opened.value);
    expect(html.startsWith("<!doctype html>")).toBe(true);
    expect(html).toContain(PERSON.email);
    expect(html).not.toContain("other@example.test");
  });
});
