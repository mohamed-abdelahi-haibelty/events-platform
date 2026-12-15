import { afterAll, beforeEach, describe, expect, inject, test, vi } from "vitest";

import { createTestDatabase, getTestDatabaseUrl } from "../helpers/db";
import { emailDailyUsage, emailOutbox } from "@/db/schema/email";
import { testMailbox } from "@/db/test-support/test-mailbox";
import { EMAIL } from "@/lib/config";
import { isUsageReportDay } from "@/lib/usage/thresholds";

const { afterCallbacks } = vi.hoisted(() => ({ afterCallbacks: [] as (() => Promise<void>)[] }));
vi.mock("server-only", () => ({}));
// The reminder step builds card paths; the router's navigation module needs a Next runtime.
vi.mock("@/lib/i18n/navigation", () => ({
  getPathname: ({ locale }: { locale: string }) => `/${locale}`,
}));
vi.mock("next/server", () => ({
  connection: vi.fn(),
  after: (callback: () => Promise<void>) => afterCallbacks.push(callback),
}));

const database = createTestDatabase(inject("databaseName"));
const testUrl = new URL(getTestDatabaseUrl());
testUrl.pathname = `/${inject("databaseName")}`;
const secret = "integration-cron-secret";
vi.stubEnv("DATABASE_URL", testUrl.toString());
vi.stubEnv("APP_ENV", "test");
vi.stubEnv("CRON_SECRET", secret);
const { db: applicationDb } = await import("@/db");
const { enqueue } = await import("@/lib/email/outbox");
const { kickOutbox } = await import("@/lib/email/kick");
const { getEmailStats, purgeEmail } = await import("@/lib/email/maintenance");
const { GET } = await import("@/app/api/cron/daily/route");

beforeEach(async () => {
  afterCallbacks.length = 0;
  await database.reset();
});
afterAll(() => Promise.all([database.close(), applicationDb.$client.end()]));

const code = { code: "482913", expiresInMinutes: 10 };
const queue = (dedupeKey: string, sendAfter = new Date()) =>
  enqueue(applicationDb, "verification-code", `${dedupeKey}@example.test`, code, {
    locale: "fr",
    priority: "notice",
    dedupeKey,
    sendAfter,
  });
const cronRequest = (authorization?: string) =>
  new Request("http://localhost/api/cron/daily", {
    headers: authorization ? { authorization } : {},
  });

describe("daily cron route", () => {
  test("rejects a request without the secret, or with a wrong one, and does nothing", async () => {
    await queue("notice:1");
    for (const request of [
      cronRequest(),
      cronRequest("Bearer wrong-secret"),
      cronRequest(secret),
    ]) {
      const response = await GET(request);
      expect(response.status).toBe(401);
      expect(response.headers.get("Cache-Control")).toBe("no-store");
      expect(await response.json()).toMatchObject({ error: { code: "UNAUTHENTICATED" } });
    }
    const [row] = await database.db.select({ status: emailOutbox.status }).from(emailOutbox);
    expect(row?.status).toBe("queued");
  });

  test("with the secret, drains the outbox and purges old rows", async () => {
    await queue("notice:1");
    const old = new Date(Date.now() - 31 * 24 * 60 * 60 * 1000);
    await database.db.insert(emailOutbox).values({
      toAddress: "old@example.test",
      template: "verification-code",
      payload: code,
      locale: "fr",
      priority: 2,
      status: "sent",
      dedupeKey: "notice:old",
      updatedAt: old,
    });
    const response = await GET(cronRequest(`Bearer ${secret}`));
    const body = (await response.json()) as { ok: boolean; steps: { step: string }[] };
    expect(response.status).toBe(200);
    expect(body).toMatchObject({
      ok: true,
      steps: [
        { step: "auth-purge", ok: true, codes: 0, limits: 0, libraryLimits: 0 },
        { step: "organizer-documents-retention", ok: true, deleted: 0 },
        { step: "data-request-erasure", ok: true, erased: 0, released: 0 },
        { step: "admin-summary", ok: true, waiting: 0, queued: 0 },
        // Weekly (Mondays): skipped on every other day of the run.
        isUsageReportDay(new Date())
          ? { step: "usage-report", ok: true, queued: 0 }
          : { step: "usage-report", ok: true, skipped: 1 },
        { step: "event-cancelled-notices", ok: true, queued: 0 },
        { step: "card-resend", ok: true, queued: 0 },
        { step: "reminders", ok: true, events: 0, enqueued: 0 },
        { step: "day-notifications", ok: true, events: 0, created: 0 },
        { step: "registration-digests", ok: true, created: 0, queued: 0 },
        { step: "scanner-mornings", ok: true, created: 0, queued: 0 },
        { step: "report-ready", ok: true, events: 0, enqueued: 0 },
        { step: "option-reminders", ok: true, events: 0, emailed: 0, pushed: 0 },
        { step: "audit-log-retention", ok: true, deleted: 0 },
        { step: "sponsor-inquiries-retention", ok: true, deleted: 0 },
        { step: "email-outbox", ok: true, sent: 1 },
        // No VAPID keys in this test environment: push stays off, nothing is claimed.
        { step: "push-outbox", ok: true, processed: 0 },
        { step: "email-purge", ok: true, outbox: 1 },
        { step: "push-purge", ok: true, notifications: 0 },
        { step: "media-orphans", ok: true, skipped: 1 },
      ],
    });
    expect(JSON.stringify(body)).not.toContain("@example.test");
    const rows = await database.db
      .select({ key: emailOutbox.dedupeKey, status: emailOutbox.status })
      .from(emailOutbox);
    expect(rows).toEqual([{ key: "notice:1", status: "sent" }]);
  });
});

describe("purge", () => {
  test("keeps queued and recent rows, removes finished rows, usage days and test mail past retention", async () => {
    const now = new Date("2026-03-31T12:00:00.000Z");
    const days = (n: number) => new Date(now.getTime() - n * 24 * 60 * 60 * 1000);
    const base = { template: "verification-code", payload: code, locale: "fr", priority: 2 };
    await database.db.insert(emailOutbox).values([
      {
        ...base,
        toAddress: "a@x.test",
        dedupeKey: "old-sent",
        status: "sent",
        updatedAt: days(31),
      },
      {
        ...base,
        toAddress: "b@x.test",
        dedupeKey: "old-failed",
        status: "failed",
        updatedAt: days(40),
      },
      {
        ...base,
        toAddress: "c@x.test",
        dedupeKey: "old-queued",
        status: "queued",
        updatedAt: days(40),
      },
      {
        ...base,
        toAddress: "d@x.test",
        dedupeKey: "recent-sent",
        status: "sent",
        updatedAt: days(29),
      },
    ]);
    await database.db.insert(emailDailyUsage).values([
      { day: "2026-02-28", sentCount: 3 },
      { day: "2026-03-30", sentCount: 4 },
    ]);
    await database.db.insert(testMailbox).values([
      {
        id: crypto.randomUUID(),
        toAddress: "a@x.test",
        template: "t",
        subject: "s",
        textBody: "b",
        payload: {},
        createdAt: days(3),
      },
      {
        id: crypto.randomUUID(),
        toAddress: "b@x.test",
        template: "t",
        subject: "s",
        textBody: "b",
        payload: {},
        createdAt: days(1),
      },
    ]);
    expect(await purgeEmail(now)).toEqual({ outbox: 2, usage: 1, testMailbox: 1, linkUses: 0 });
    const keys = await database.db.select({ key: emailOutbox.dedupeKey }).from(emailOutbox);
    expect(keys.map((row) => row.key).sort()).toEqual(["old-queued", "recent-sent"]);
  });
});

describe("admin numbers", () => {
  test("sent today, queued and the age of the oldest queued email", async () => {
    const now = new Date();
    expect(await getEmailStats(now)).toEqual({
      sentToday: 0,
      queued: 0,
      oldestQueuedAgeSeconds: null,
    });
    await database.db.insert(emailOutbox).values({
      toAddress: "a@x.test",
      template: "verification-code",
      payload: code,
      locale: "fr",
      priority: 3,
      dedupeKey: "reminder:1",
      createdAt: new Date(now.getTime() - 90_000),
    });
    await queue("notice:2");
    await database.db
      .insert(emailDailyUsage)
      .values({ day: now.toISOString().slice(0, 10), sentCount: 7 });
    expect(await getEmailStats(now)).toEqual({
      sentToday: 7,
      queued: 2,
      oldestQueuedAgeSeconds: 90,
    });
  });
});

describe("kickOutbox", () => {
  test("sends a few queued emails after the response, never all of them", async () => {
    for (let index = 0; index < EMAIL.kickBatchSize + 2; index++) await queue(`notice:${index}`);
    kickOutbox();
    const rowsBefore = await database.db.select({ s: emailOutbox.status }).from(emailOutbox);
    expect(rowsBefore.every((row) => row.s === "queued")).toBe(true);
    expect(afterCallbacks).toHaveLength(1);
    await afterCallbacks[0]?.();
    expect(await database.db.select().from(testMailbox)).toHaveLength(EMAIL.kickBatchSize);
  });
});

test("security cleanup removes expired verification and limiter records, keeping recent ones", async () => {
  const { verification, rateLimit } = await import("@/db/schema/auth");
  const { rateLimits } = await import("@/db/schema/rate-limits");
  const { purgeAuth } = await import("@/lib/auth/maintenance");
  const now = new Date();
  const old = new Date(now.getTime() - 3 * 86400_000);
  await database.db.insert(verification).values([
    { id: "old", identifier: "old", value: "hashed", expiresAt: old },
    { id: "recent", identifier: "recent", value: "hashed", expiresAt: now },
  ]);
  await database.db.insert(rateLimits).values({ key: "old", windowStart: old, count: 1 });
  await database.db
    .insert(rateLimit)
    .values({ id: "old", key: "old", lastRequest: old.getTime(), count: 1 });
  expect(await purgeAuth(now)).toEqual({ codes: 1, limits: 1, libraryLimits: 1 });
  expect(await database.db.select({ id: verification.id }).from(verification)).toEqual([
    { id: "recent" },
  ]);
});
