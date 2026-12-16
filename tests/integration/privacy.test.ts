import { and, eq, sql } from "drizzle-orm";
import { v7 } from "uuid";
import { afterAll, beforeEach, describe, expect, inject, test, vi } from "vitest";
import type * as SessionModule from "@/lib/authz/session";

import { auditLog } from "@/db/schema/audit";
import { session, user } from "@/db/schema/auth";
import { emailOutbox } from "@/db/schema/email";
import { eventStaff } from "@/db/schema/event-staff";
import { notificationPreferences, pushSubscriptions } from "@/db/schema/notifications";
import { organizers } from "@/db/schema/organizers";
import { testMailbox } from "@/db/test-support/test-mailbox";
import { createAuth } from "@/lib/auth/create-auth";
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
    redirects: [] as string[],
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
vi.mock("@/lib/i18n/navigation", () => ({
  getPathname: () => "/",
  redirect: (target: { href: string }) => void state.redirects.push(target.href),
}));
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

const { confirmDataDownloadAction, requestAccountDeletionAction } =
  await import("@/features/privacy/actions");
const { requestAccountDeletion } = await import("@/features/privacy/service");
const { executeErasure, eraseDueDeletions } = await import("@/features/privacy/erasure");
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
  state.redirects.length = 0;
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

const delivered = new Map<string, string>();
const auth = createAuth(db, {
  secret: "integration-privacy-auth-secret-with-32-characters",
  baseURL: "http://localhost:3000",
  sendCode: async (email, code) => void delivered.set(email, code),
});

async function signIn(email: string) {
  await auth.api.sendVerificationOTP({ body: { email, type: "sign-in" } });
  return auth.api.signInEmailOTP({ body: { email, otp: delivered.get(email) ?? "" } });
}

async function registeredCount(eventId: string) {
  const [row] = await db
    .select({ value: events.registeredCount })
    .from(events)
    .where(eq(events.id, eventId));
  return row?.value;
}

async function requestDeletion(userId = personId) {
  return requestAccountDeletion(db, {
    userId,
    channel: "account",
    actor: { id: userId, role: "user" },
  });
}

describe("account deletion request", () => {
  test("deactivates at once: sessions revoked, sign-in refused, upcoming places released", async () => {
    await signIn(PERSON.email);
    expect(await db.select().from(session).where(eq(session.userId, personId))).toHaveLength(1);
    as(personId);
    const result = await requestAccountDeletionAction({ code: "123456", confirm: true }, "fr");
    expect(result).toMatchObject({ ok: true, data: { manualReview: false } });
    expect(state.redirects).toEqual(["/account-deleted"]);

    const [request] = await db.select().from(dataRequests);
    expect(request).toMatchObject({ kind: "deletion", status: "open", manualReview: false });
    const days =
      ((request?.dueAt.getTime() ?? 0) - (request?.createdAt.getTime() ?? 0)) / 86_400_000;
    expect(days).toBe(30);
    expect(await db.select().from(session).where(eq(session.userId, personId))).toEqual([]);
    const statuses = await db
      .select({ eventId: registrations.eventId, status: registrations.status })
      .from(registrations)
      .where(eq(registrations.userId, personId));
    expect(statuses).toEqual(
      expect.arrayContaining([
        { eventId: pastEventId, status: "confirmed" },
        { eventId: futureEventId, status: "cancelled" },
      ]),
    );
    expect(await registeredCount(futureEventId)).toBe(0);
    const mails = await db
      .select({ template: emailOutbox.template, to: emailOutbox.toAddress })
      .from(emailOutbox);
    expect(mails).toEqual([{ template: "data-request-received", to: PERSON.email }]);
    const audits = await db.select({ action: auditLog.action }).from(auditLog);
    expect(audits.map((entry) => entry.action).sort()).toEqual([
      "account.deactivated",
      "data_request.created",
    ]);
    await expect(signIn(PERSON.email)).rejects.toMatchObject({
      body: { code: "ACCOUNT_DEACTIVATED" },
    });
  });

  test("a wrong code changes nothing; a second request is refused", async () => {
    as(personId);
    state.codeOk = false;
    expect(
      await requestAccountDeletionAction({ code: "000000", confirm: true }, "fr"),
    ).toMatchObject({ ok: false, error: { code: "CODE_INVALID" } });
    expect(await db.select().from(dataRequests)).toEqual([]);
    state.codeOk = true;
    expect((await requestAccountDeletionAction({ code: "123456", confirm: true }, "fr")).ok).toBe(
      true,
    );
    expect(
      await requestAccountDeletionAction({ code: "123456", confirm: true }, "fr"),
    ).toMatchObject({ ok: false, error: { code: "CONFLICT" } });
  });

  test("an organizer with upcoming events is flagged for an administrator, not deactivated", async () => {
    const own = await createOrganizer(db, { ownerUserId: personId });
    await createEvent(db, {
      organizerId: own.id,
      status: "published",
      startsAt: new Date("2027-02-01T10:00Z"),
      endsAt: new Date("2027-02-01T18:00Z"),
    });
    const outcome = await requestDeletion();
    expect(outcome.manualReview).toBe(true);
    const [request] = await db.select().from(dataRequests);
    expect(request?.manualReview).toBe(true);
    const [future] = await db
      .select({ status: registrations.status })
      .from(registrations)
      .where(and(eq(registrations.userId, personId), eq(registrations.eventId, futureEventId)));
    expect(future?.status).toBe("confirmed");
    expect((await signIn(PERSON.email)).user.id).toBe(personId);
  });
});

/** Every text and JSON column of the application schema that mentions one of `needles`. */
async function findIdentity(needles: string[]) {
  const columns = await db.execute<{ table_name: string; column_name: string }>(sql`
    select table_name, column_name from information_schema.columns
    where table_schema = 'public'
      and data_type in ('text', 'jsonb', 'json', 'character varying')
      -- The test mailbox stands in for the provider's inbox: mail already delivered.
      and table_name <> 'test_mailbox'`);
  const hits: string[] = [];
  for (const { table_name: table, column_name: column } of columns.rows) {
    const found = await db.execute<{ n: number }>(
      sql`select count(*)::int as n from ${sql.identifier(table)} where ${sql.identifier(column)}::text ilike any(array[${sql.join(
        needles.map((needle) => sql`${`%${needle}%`}`),
        sql`, `,
      )}])`,
    );
    if ((found.rows[0]?.n ?? 0) > 0) hits.push(`${table}.${column}`);
  }
  return hits;
}

describe("erasure", () => {
  async function richAccount() {
    await signIn(PERSON.email);
    const own = await createOrganizer(db, {
      ownerUserId: personId,
      contactEmail: PERSON.email,
      contactPhone: PERSON.phone,
    });
    await db.insert(notificationPreferences).values({ userId: personId });
    await db.insert(pushSubscriptions).values({
      userId: personId,
      endpoint: "https://push.example.test/endpoint-1",
      p256dh: "key",
      auth: "secret",
      userAgentLabel: "Phone",
      locale: "fr",
      timeZone: "Africa/Nouakchott",
    });
    await db.insert(eventStaff).values({
      eventId: pastEventId,
      email: PERSON.email,
      userId: personId,
      invitedBy: ownerId,
    });
    return own;
  }

  test("no table keeps the name, email or phone; past counts and attendance stay", async () => {
    await richAccount();
    const attendanceBefore = await db.select({ id: checkIns.id }).from(checkIns);
    const pastCount = await registeredCount(pastEventId);
    const { requestId } = await requestDeletion();
    const adminId = (await createUser(db, { role: "admin" })).id;

    const identity = [PERSON.firstName, PERSON.lastName, PERSON.email, "36001122"];
    // The scan sees the person before the erasure (it is not vacuous).
    expect(await findIdentity(identity)).toEqual(
      expect.arrayContaining([
        "user.email",
        "registrations.shared_profile",
        "organizers.contact_email",
      ]),
    );
    const outcome = await executeErasure(db, { requestId, actorId: adminId, note: "Effacé." });
    expect(outcome.status).toBe("erased");
    expect(await findIdentity(identity)).toEqual([]);

    expect(await registeredCount(pastEventId)).toBe(pastCount);
    expect(await registeredCount(futureEventId)).toBe(0);
    expect(await db.select({ id: checkIns.id }).from(checkIns)).toEqual(attendanceBefore);
    const [past] = await db
      .select({ profile: registrations.sharedProfile, status: registrations.status })
      .from(registrations)
      .where(and(eq(registrations.userId, personId), eq(registrations.eventId, pastEventId)));
    expect(past).toEqual({ profile: { first_name: "", last_name: "" }, status: "confirmed" });
    const [tombstone] = await db.select().from(user).where(eq(user.id, personId));
    expect(tombstone?.email).toBe(`deleted-${personId}@erased.invalid`);
    const [request] = await db.select().from(dataRequests).where(eq(dataRequests.id, requestId));
    expect(request).toMatchObject({
      status: "closed",
      handledBy: adminId,
      resolutionNote: "Effacé.",
    });
    const [last] = await db
      .select({ template: testMailbox.template })
      .from(testMailbox)
      .where(eq(testMailbox.toAddress, PERSON.email));
    expect(last?.template).toBe("account-deleted");
    const [owned] = await db
      .select({ owner: organizers.ownerUserId })
      .from(organizers)
      .where(eq(organizers.ownerUserId, personId));
    expect(owned?.owner).toBe(personId);
  });

  test("running it again changes nothing (idempotent)", async () => {
    const { requestId } = await requestDeletion();
    await executeErasure(db, { requestId, actorId: null, note: null });
    const snapshot = await db.select().from(registrations);
    expect(await executeErasure(db, { requestId, actorId: null, note: null })).toEqual({
      status: "already_closed",
    });
    expect(await db.select().from(registrations)).toEqual(snapshot);
    const erased = await db
      .select({ id: auditLog.id })
      .from(auditLog)
      .where(eq(auditLog.action, "account.erased"));
    expect(erased).toHaveLength(1);
  });

  test("a failure part-way leaves everything as it was (atomic)", async () => {
    await richAccount();
    const { requestId } = await requestDeletion();
    const before = await db.select().from(registrations);
    // The resolution note's length check fails on the last write of the transaction.
    await expect(
      executeErasure(db, { requestId, actorId: null, note: "x".repeat(2001) }),
    ).rejects.toThrow();
    const [account] = await db
      .select({ email: user.email })
      .from(user)
      .where(eq(user.id, personId));
    expect(account?.email).toBe(PERSON.email);
    expect(await db.select().from(registrations)).toEqual(before);
    expect(await db.select().from(pushSubscriptions)).toHaveLength(1);
    const [request] = await db.select().from(dataRequests).where(eq(dataRequests.id, requestId));
    expect(request?.status).toBe("open");
  });

  test("the daily step erases requests due today, but never a flagged one", async () => {
    const due = await requestDeletion(otherId);
    const flaggedOwner = (await createUser(db, { email: "busy@example.test" })).id;
    const busy = await createOrganizer(db, { ownerUserId: flaggedOwner });
    await createEvent(db, {
      organizerId: busy.id,
      status: "published",
      startsAt: new Date("2027-02-01T10:00Z"),
      endsAt: new Date("2027-02-01T18:00Z"),
    });
    const flagged = await requestDeletion(flaggedOwner);
    const notYet = await requestDeletion(personId);
    await db
      .update(dataRequests)
      .set({ dueAt: new Date(Date.now() - 1000) })
      .where(sql`${dataRequests.id} in (${due.requestId}, ${flagged.requestId})`);
    const result = await eraseDueDeletions(db, new Date());
    expect(result.erased).toBe(1);
    const rows = await db
      .select({ id: dataRequests.id, status: dataRequests.status })
      .from(dataRequests);
    expect(rows).toEqual(
      expect.arrayContaining([
        { id: due.requestId, status: "closed" },
        { id: flagged.requestId, status: "open" },
        { id: notYet.requestId, status: "open" },
      ]),
    );
  });
});

const adminActions = await import("@/features/privacy/admin-actions");
const { countDataRequests, listDataRequests, getDataRequestForAdmin } =
  await import("@/features/privacy/admin-queries");
const { countAdminQueues } = await import("@/lib/admin/queues");
const { createDataRequest } = await import("@/features/privacy/service");

describe("administrators", () => {
  let adminId: string;
  beforeEach(async () => {
    adminId = (await createUser(db, { role: "admin", name: "Admin Agence" })).id;
  });

  async function rectification(details = "Mon nom est mal écrit pour le forum.") {
    return createDataRequest(db, {
      userId: personId,
      kind: "rectification",
      channel: "account",
      details,
      actor: { id: personId, role: "user" },
    });
  }

  test("only administrators read the queue and a request's data", async () => {
    const { id } = await rectification();
    as(personId);
    await expect(
      listDataRequests({ kind: null, status: "active", search: null }, null),
    ).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(getDataRequestForAdmin(id, "fr")).rejects.toMatchObject({ code: "FORBIDDEN" });
    as(adminId, "admin");
    const page = await listDataRequests({ kind: null, status: "active", search: null }, null);
    expect(page.rows).toEqual([
      expect.objectContaining({ id, kind: "rectification", email: PERSON.email }),
    ]);
  });

  test("the queue finds a person by e-mail, counts what is late and lists closed requests newest first", async () => {
    const { id } = await rectification();
    const other = await createUser(db, { email: "autre.personne@example.mr" });
    const late = await createDataRequest(db, {
      userId: other.id,
      kind: "access",
      channel: "email",
      details: null,
      actor: { id: adminId, role: "admin" },
      now: new Date(Date.now() - 40 * 24 * 60 * 60 * 1000),
    });
    as(adminId, "admin");
    const search = async (q: string) =>
      (await listDataRequests({ kind: null, status: "active", search: q }, null)).rows.map(
        (row) => row.id,
      );
    expect(await search("AUTRE.personne")).toEqual([late.id]);
    expect(await search("%")).toEqual([]);
    await expect(countDataRequests()).resolves.toEqual({
      active: 2,
      open: 2,
      inProgress: 0,
      overdue: 1,
      dueSoon: 0,
      manual: 0,
      closed: 0,
      kinds: { access: 1, rectification: 1, deletion: 0 },
    });

    await db
      .update(dataRequests)
      .set({ status: "closed", closedAt: new Date(Date.now() - 60_000) })
      .where(eq(dataRequests.id, late.id));
    await db
      .update(dataRequests)
      .set({ status: "closed", closedAt: new Date() })
      .where(eq(dataRequests.id, id));
    const closed = await listDataRequests({ kind: null, status: "closed", search: null }, null);
    expect(closed.rows.map((row) => row.id)).toEqual([id, late.id]);
    expect(closed.rows[0]?.closedAt).toBeInstanceOf(Date);
  });

  test("a second open request of the same kind asks for confirmation", async () => {
    await rectification();
    as(adminId, "admin");
    const input = { email: PERSON.email, kind: "rectification", channel: "phone" };
    expect(await adminActions.createDataRequestForUserAction(input, "fr")).toMatchObject({
      ok: false,
      error: { code: "DATA_REQUEST_EXISTS" },
    });
    expect(
      await adminActions.createDataRequestForUserAction({ ...input, another: true }, "fr"),
    ).toMatchObject({ ok: true });
    // Another kind is another request.
    expect(
      await adminActions.createDataRequestForUserAction({ ...input, kind: "access" }, "fr"),
    ).toMatchObject({ ok: true });
  });

  test("the queue goes back to the page that was left", async () => {
    const { PRIVACY } = await import("@/lib/config");
    const start = Date.now();
    await db.insert(dataRequests).values(
      Array.from({ length: PRIVACY.pageSize + 2 }, (_, index) => ({
        userId: personId,
        kind: "access" as const,
        dueAt: new Date(start + index * 60_000),
      })),
    );
    as(adminId, "admin");
    const filters = { kind: null, status: "active" as const, search: null };
    const first = await listDataRequests(filters, null);
    const second = await listDataRequests(filters, first.next);
    expect([first.previous, second.rows.length, second.next]).toEqual([null, 2, null]);
    const again = await listDataRequests(filters, second.previous, true);
    expect(again.rows.map((row) => row.id)).toEqual(first.rows.map((row) => row.id));
    expect([again.previous, again.next]).toEqual([null, first.next]);
  });

  test("opening a request's data writes an audit row", async () => {
    const { id } = await rectification();
    as(adminId, "admin");
    const data = await getDataRequestForAdmin(id, "fr");
    expect(data?.person).toMatchObject({ email: PERSON.email, registrations: 2 });
    expect(data?.registrations).toHaveLength(2);
    const views = await db
      .select({ actorId: auditLog.actorId })
      .from(auditLog)
      .where(and(eq(auditLog.entityId, id), eq(auditLog.action, "data_request.data_viewed")));
    expect(views).toEqual([{ actorId: adminId }]);
  });

  test("start, then close: a note is required and the person is told", async () => {
    const { id } = await rectification();
    as(adminId, "admin");
    expect((await adminActions.startDataRequestAction({ requestId: id }, "fr")).ok).toBe(true);
    expect(await adminActions.startDataRequestAction({ requestId: id }, "fr")).toMatchObject({
      ok: false,
      error: { code: "INVALID_TRANSITION" },
    });
    expect(
      await adminActions.closeDataRequestAction({ requestId: id, note: "  " }, "fr"),
    ).toMatchObject({ ok: false, error: { code: "VALIDATION_FAILED" } });
    expect(
      (await adminActions.closeDataRequestAction({ requestId: id, note: "Corrigé." }, "fr")).ok,
    ).toBe(true);
    const [row] = await db.select().from(dataRequests).where(eq(dataRequests.id, id));
    expect(row).toMatchObject({ status: "closed", handledBy: adminId, resolutionNote: "Corrigé." });
    const mails = await db
      .select({ template: emailOutbox.template })
      .from(emailOutbox)
      .where(eq(emailOutbox.toAddress, PERSON.email));
    expect(mails.map((mail) => mail.template).sort()).toEqual([
      "data-request-closed",
      "data-request-received",
    ]);
    const actions = await db
      .select({ action: auditLog.action })
      .from(auditLog)
      .where(eq(auditLog.entityId, id));
    expect(actions.map((entry) => entry.action).sort()).toEqual([
      "data_request.closed",
      "data_request.created",
      "data_request.started",
    ]);
  });

  test("a request received by phone is recorded for the account; unknown addresses are refused", async () => {
    as(adminId, "admin");
    const created = await adminActions.createDataRequestForUserAction(
      { email: PERSON.email.toUpperCase(), kind: "rectification", channel: "phone", details: "" },
      "fr",
    );
    if (!created.ok) throw new Error(created.error.code);
    const [row] = await db.select().from(dataRequests).where(eq(dataRequests.id, created.data.id));
    expect(row).toMatchObject({
      userId: personId,
      channel: "phone",
      createdBy: adminId,
      details: null,
    });
    expect(
      await adminActions.createDataRequestForUserAction(
        { email: "nobody@example.test", kind: "access", channel: "email" },
        "fr",
      ),
    ).toMatchObject({ ok: false, error: { code: "NOT_FOUND" } });
  });

  test("closing a deletion request erases the account", async () => {
    const { requestId } = await requestDeletion();
    as(adminId, "admin");
    expect(
      (await adminActions.closeDataRequestAction({ requestId, note: "Effacé." }, "fr")).ok,
    ).toBe(true);
    const [account] = await db
      .select({ email: user.email })
      .from(user)
      .where(eq(user.id, personId));
    expect(account?.email).toBe(`deleted-${personId}@erased.invalid`);
  });

  test("a correction amends one shared field of the person's own registration and tells the organizer", async () => {
    const { id } = await rectification();
    const [mine] = await db
      .select({ id: registrations.id })
      .from(registrations)
      .where(and(eq(registrations.userId, personId), eq(registrations.eventId, pastEventId)));
    const [theirs] = await db
      .select({ id: registrations.id })
      .from(registrations)
      .where(eq(registrations.userId, otherId));
    if (!mine || !theirs) throw new Error("fixtures missing");
    as(adminId, "admin");
    const correct = (registrationId: string, field: string, value: string) =>
      adminActions.correctSnapshotAction({ requestId: id, registrationId, field, value }, "fr");

    expect((await correct(mine.id, "last_name", "Sow Kane")).ok).toBe(true);
    const [after] = await db
      .select({ profile: registrations.sharedProfile })
      .from(registrations)
      .where(eq(registrations.id, mine.id));
    expect(after?.profile).toMatchObject({ first_name: PERSON.firstName, last_name: "Sow Kane" });
    expect(await correct(theirs.id, "last_name", "X")).toMatchObject({
      ok: false,
      error: { code: "NOT_FOUND" },
    });
    expect(await correct(mine.id, "birth_date", "1999-04-02")).toMatchObject({
      ok: false,
      error: { code: "NOT_FOUND" },
    });
    expect(await correct(mine.id, "email", "not-an-email")).toMatchObject({
      ok: false,
      error: { code: "VALIDATION_FAILED" },
    });
    const notices = await db
      .select({ template: emailOutbox.template })
      .from(emailOutbox)
      .where(eq(emailOutbox.template, "registrant-data-corrected"));
    expect(notices).toHaveLength(1);
    const corrections = await db
      .select({ metadata: auditLog.metadata })
      .from(auditLog)
      .where(eq(auditLog.action, "data_request.snapshot_corrected"));
    expect(corrections).toEqual([{ metadata: { relatedId: mine.id, to: "last_name" } }]);
    expect(JSON.stringify(corrections)).not.toContain("Sow Kane");
  });

  test("the daily summary counts open requests and those due within five days", async () => {
    const { id } = await rectification();
    await rectification("Une autre correction à faire.");
    await db
      .update(dataRequests)
      .set({ dueAt: new Date(Date.now() + 3 * 86_400_000) })
      .where(eq(dataRequests.id, id));
    const queues = await countAdminQueues(db);
    expect(queues.find((queue) => queue.key === "dataRequests")?.count).toBe(2);
    expect(queues.find((queue) => queue.key === "dataRequestsDue")?.count).toBe(1);
  });
});
