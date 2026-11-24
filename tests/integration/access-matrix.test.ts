import { eq } from "drizzle-orm";
import type * as NextServer from "next/server";
import { v7 } from "uuid";
import { afterAll, beforeAll, beforeEach, describe, expect, inject, test, vi } from "vitest";

import { eventClaims } from "@/db/schema/claims";
import { eventStaff } from "@/db/schema/event-staff";
import { eventDays } from "@/db/schema/events";
import { notifications, pushSubscriptions } from "@/db/schema/notifications";
import { optionRequests } from "@/db/schema/options";
import { organizerDocuments } from "@/db/schema/organizers";
import { registrations } from "@/db/schema/registrations";
import { sponsorInquiries } from "@/db/schema/sponsor-inquiries";
import { PRIVACY_POLICY_VERSION } from "@/lib/config";
import { serverEnv } from "@/lib/env";

import { securityInventory } from "../../scripts/security-inventory";
import { createUser, createOrganizer, createEvent } from "../helpers/factories";
import { foreignEndpoint, matrixActions } from "../helpers/security/actions";
import { matrixRoutes } from "../helpers/security/routes";
import { createTestDatabase } from "../helpers/db";

const current = vi.hoisted(() => {
  process.env.APP_ENV = "test";
  process.env.BETTER_AUTH_SECRET = "synthetic-integration-access-matrix-only";
  return { userId: null as string | null };
});
vi.mock("server-only", () => ({}));
vi.mock("next-intl/server", () => ({ getTranslations: async () => (key: string) => key }));
vi.mock("@/lib/i18n/navigation", () => ({
  getPathname: ({ href }: { href: string | { pathname: string } }) =>
    typeof href === "string" ? href : href.pathname,
}));
vi.mock("next/headers", () => ({
  headers: async () => new Headers(current.userId ? { cookie: "hec.session_token=fixture" } : {}),
  cookies: async () => ({ get: () => undefined }),
}));
vi.mock("next/server", async (original) => ({
  ...(await original<typeof NextServer>()),
  connection: async () => {},
}));
vi.mock("@/lib/auth/server", () => ({
  auth: {
    api: {
      getSession: async () =>
        current.userId
          ? { user: { id: current.userId }, session: { createdAt: new Date() } }
          : null,
    },
  },
}));

const database = createTestDatabase(inject("databaseName"));
const db = database.db;
vi.mock("@/db", () => ({
  get db() {
    return db;
  },
}));

const ids = {
  ownerId: v7(),
  organizerId: v7(),
  eventId: v7(),
  eventDayId: v7(),
  staffId: v7(),
  registrationId: v7(),
  inquiryId: v7(),
  notificationId: v7(),
  pushDeviceId: v7(),
  claimId: v7(),
  invoiceId: v7(),
  documentId: v7(),
  otherId: v7(),
};
const actors = [
  { label: "anonymous", id: null },
  { label: "participant", id: v7() },
  { label: "other organizer", id: v7() },
  { label: "other event scanner", id: v7() },
  { label: "suspended", id: v7() },
] as const;
const cardToken = "AbCdEfGhIjKlMnOpQrStUv";
const actions = matrixActions(ids);
const routes = matrixRoutes(ids);

beforeAll(async () => {
  await database.reset();
  for (const actor of actors)
    if (actor.id)
      await createUser(db, {
        id: actor.id,
        profileCompletedAt: new Date(),
        banned: actor.label === "suspended",
      });
  const owner = await createUser(db, { id: ids.ownerId });
  const target = await createOrganizer(db, { id: ids.organizerId, ownerUserId: owner.id });
  const foreignOwner = await createOrganizer(db, { ownerUserId: actors[2].id });
  const foreignEvent = await createEvent(db, {
    organizerId: foreignOwner.id,
    status: "published",
    qrEnabled: true,
    ctaMode: "register",
  });
  await createEvent(db, {
    id: ids.eventId,
    organizerId: target.id,
    status: "published",
    qrEnabled: true,
    ctaMode: "register",
  });
  await db.update(eventDays).set({ id: ids.eventDayId }).where(eq(eventDays.eventId, ids.eventId));
  await db.insert(eventStaff).values([
    {
      id: ids.staffId,
      eventId: ids.eventId,
      userId: owner.id,
      email: owner.email,
      invitedBy: owner.id,
    },
    {
      eventId: foreignEvent.id,
      userId: actors[3].id,
      email: `${actors[3].id}@example.test`,
      invitedBy: actors[2].id,
    },
  ]);
  await db.insert(registrations).values({
    id: ids.registrationId,
    eventId: ids.eventId,
    userId: owner.id,
    sharedProfile: { first_name: "Owner", last_name: "Fixture" },
    consentPolicyVersion: PRIVACY_POLICY_VERSION,
    consentedAt: new Date(),
    cardToken,
    qrNonce: "access-matrix",
  });
  await db.insert(sponsorInquiries).values({
    id: ids.inquiryId,
    eventId: ids.eventId,
    name: "Synthetic inquiry",
    company: "Fixture company",
    email: "fixture@example.test",
    message: "A synthetic inquiry message",
    locale: "fr",
  });
  await db.insert(organizerDocuments).values({
    id: ids.documentId,
    organizerId: target.id,
    uploadedBy: owner.id,
    assetPublicId: "dev/private_document/fixture-document",
    format: "pdf",
  });
  await db.insert(eventClaims).values({
    id: ids.claimId,
    eventId: foreignEvent.id,
    organizerId: target.id,
    evidencePublicId: "dev/private_document/fixture-evidence",
    evidenceFormat: "pdf",
    message: "Fixture claim",
    submittedBy: owner.id,
  });
  await db.insert(optionRequests).values({
    id: ids.invoiceId,
    eventId: ids.eventId,
    option: "qr_scan",
    requestedBy: owner.id,
    invoicePublicId: "dev/private_document/fixture-invoice",
    invoiceFormat: "pdf",
  });
  await db.insert(notifications).values({
    id: ids.notificationId,
    userId: owner.id,
    category: "card_updated",
    title: "Fixture",
    body: "Fixture",
    url: "/fr",
    tag: "fixture",
    dedupeKey: "fixture",
  });
  await db.insert(pushSubscriptions).values({
    id: ids.pushDeviceId,
    userId: owner.id,
    endpoint: foreignEndpoint,
    p256dh: "fixture",
    auth: "fixture",
    userAgentLabel: "fixture",
    locale: "fr",
    timeZone: "Africa/Nouakchott",
  });
});

beforeEach(() => {
  vi.restoreAllMocks();
  current.userId = null;
});

afterAll(() => database.close());

test("every exported Server Action and route method has a review and a matrix policy", () => {
  const entries = [...actions, ...routes].map(({ entry }) => entry).sort();
  expect(entries).toEqual(securityInventory());
});

test.each(actions)("validates input for $entry", async ({ action }) => {
  expect(await action(null, "fr")).toMatchObject({
    ok: false,
    error: { code: "VALIDATION_FAILED" },
  });
});

describe.each(actors)("$label", ({ label, id }) => {
  const absent = label === "anonymous" || label === "suspended";
  const testActions = actions.filter(
    ({ scope }) => scope !== "public" && (scope !== "account" || absent),
  );
  test.each(testActions)("refuses $entry", async (entry) => {
    current.userId = id;
    if (entry.scope === "development") {
      const env = serverEnv.APP_ENV;
      serverEnv.APP_ENV = "production";
      try {
        expect(await entry.action(entry.input, "fr")).toMatchObject({
          ok: false,
          error: { code: "FORBIDDEN" },
        });
      } finally {
        serverEnv.APP_ENV = env;
      }
      return;
    }
    const code =
      label === "anonymous"
        ? "UNAUTHENTICATED"
        : label === "suspended"
          ? "ACCOUNT_SUSPENDED"
          : entry.scope === "tenant"
            ? entry.foreignCode
            : "FORBIDDEN";
    expect(await entry.action(entry.input, "fr")).toMatchObject({ ok: false, error: { code } });
  });

  for (const { entry, scope, refusal, signedInRefusal } of routes) {
    const check = scope === "account" && !absent ? signedInRefusal : refusal;
    if (!check) continue;
    test(`refuses unauthorized access via ${entry}`, async () => {
      current.userId = id;
      const response = await check.run();
      expect(check.expected).toContain(response.status);
      if (check.json === null) expect(await response.json()).toBeNull();
      expect(response.headers.has("Location")).toBe(false);
      const [row] = await db
        .select({ readAt: notifications.readAt })
        .from(notifications)
        .where(eq(notifications.id, ids.notificationId));
      expect(row?.readAt).toBeNull();
    });
  }
});

test("the card link does not grant cancellation rights", async () => {
  current.userId = actors[1].id;
  const { cancelRegistrationAction } = await import("@/features/registrations/actions");
  expect(await cancelRegistrationAction({ cardToken }, "fr")).toMatchObject({
    ok: false,
    error: { code: "NOT_FOUND" },
  });
  const [row] = await db
    .select({ status: registrations.status })
    .from(registrations)
    .where(eq(registrations.id, ids.registrationId));
  expect(row?.status).toBe("confirmed");
});

test("the backup route also refuses missing and invalid credentials in production", async () => {
  const previous = { appEnv: serverEnv.APP_ENV, cronSecret: serverEnv.CRON_SECRET };
  serverEnv.APP_ENV = "production";
  serverEnv.CRON_SECRET = "integration-only-backup-bearer-secret";
  try {
    const { GET } = await import("@/app/api/cron/backup/route");
    const url = "https://example.test/api/cron/backup";
    expect((await GET(new Request(url))).status).toBe(401);
    expect(
      (await GET(new Request(url, { headers: { Authorization: "Bearer unrelated" } }))).status,
    ).toBe(401);
  } finally {
    serverEnv.APP_ENV = previous.appEnv;
    serverEnv.CRON_SECRET = previous.cronSecret;
  }
});
