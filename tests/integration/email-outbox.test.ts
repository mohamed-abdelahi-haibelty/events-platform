import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, inject, test, vi } from "vitest";

import { createTestDatabase, getTestDatabaseUrl } from "../helpers/db";
import { emailDailyUsage, emailOutbox } from "@/db/schema/email";
import { testMailbox } from "@/db/test-support/test-mailbox";
import type { EmailMessage, SendResult, Transport } from "@/lib/email/provider";

vi.mock("server-only", () => ({}));
const database = createTestDatabase(inject("databaseName"));
const testUrl = new URL(getTestDatabaseUrl());
testUrl.pathname = `/${inject("databaseName")}`;
vi.stubEnv("DATABASE_URL", testUrl.toString());
vi.stubEnv("APP_ENV", "test");
vi.stubEnv("EMAIL_DAILY_LIMIT", "");
const { db: applicationDb, withTransaction } = await import("@/db");
const { enqueue, drainOutbox } = await import("@/lib/email/outbox");
const { sendNow } = await import("@/lib/email/send-now");

beforeEach(() => database.reset());
afterAll(() => Promise.all([database.close(), applicationDb.$client.end()]));

const now = new Date("2026-03-01T10:00:00.000Z");
const day = "2026-03-01";
const code = { code: "482913", expiresInMinutes: 10 };

/** Records every message; answers with `result` after an optional delay. */
function recordingTransport(result: SendResult = { status: "sent" }, delayMs = 0) {
  const sent: EmailMessage[] = [];
  const transport: Transport = async (message) => {
    if (delayMs) await new Promise((resolve) => setTimeout(resolve, delayMs));
    sent.push(message);
    return result;
  };
  return { sent, transport };
}

async function queue(
  dedupeKey: string,
  priority: "card" | "notice" | "reminder" = "card",
  to = `${dedupeKey}@example.test`,
) {
  return enqueue(applicationDb, "verification-code", to, code, {
    locale: "fr",
    priority,
    dedupeKey,
    sendAfter: new Date(now.getTime() - 60_000),
  });
}

const setSentToday = (sentCount: number) =>
  database.db.insert(emailDailyUsage).values({ day, sentCount });

const sentToday = async () =>
  (await database.db.select().from(emailDailyUsage).where(eq(emailDailyUsage.day, day)))[0]
    ?.sentCount ?? 0;

const outboxRows = () =>
  database.db
    .select({
      dedupeKey: emailOutbox.dedupeKey,
      status: emailOutbox.status,
      attempts: emailOutbox.attempts,
      lastError: emailOutbox.lastError,
      sendAfter: emailOutbox.sendAfter,
    })
    .from(emailOutbox)
    .orderBy(emailOutbox.dedupeKey);

describe("enqueue", () => {
  test("the same dedupe key enqueued twice yields one row", async () => {
    expect(await queue("card:1")).toEqual({ queued: true });
    expect(await queue("card:1")).toEqual({ queued: false });
    expect(await outboxRows()).toHaveLength(1);
  });

  test("enqueue inside a rolled-back transaction leaves no row", async () => {
    await expect(
      withTransaction(async (tx) => {
        await enqueue(tx, "verification-code", "a@example.test", code, {
          locale: "ar",
          priority: "card",
          dedupeKey: "card:rolled-back",
        });
        throw new Error("the caller's action failed");
      }),
    ).rejects.toThrow("the caller's action failed");
    expect(await outboxRows()).toHaveLength(0);
  });

  test("a payload that does not match the template is refused", async () => {
    await expect(
      enqueue(applicationDb, "verification-code", "a@example.test", { code: "1" } as never, {
        locale: "fr",
        priority: "card",
        dedupeKey: "invalid",
      }),
    ).rejects.toThrow();
    expect(await outboxRows()).toHaveLength(0);
  });
});

describe("drainOutbox", () => {
  test("two concurrent drains never send the same row twice", async () => {
    for (let index = 0; index < 8; index++) await queue(`card:${index}`);
    const { sent, transport } = recordingTransport({ status: "sent" }, 20);
    const [first, second] = await Promise.all([
      drainOutbox({ limit: 4, now, transport }),
      drainOutbox({ limit: 4, now, transport }),
    ]);
    const ids = sent.map((message) => message.idempotencyKey);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toHaveLength(8);
    // SKIP LOCKED: the second drain takes the next rows instead of waiting for the first.
    expect([first.sent, second.sent]).toEqual([4, 4]);
    expect((await outboxRows()).every((row) => row.status === "sent")).toBe(true);
    expect(await sentToday()).toBe(8);
  });

  test("a drain skips rows another drain holds locked, without waiting for them", async () => {
    for (let index = 0; index < 4; index++) await queue(`card:${index}`);
    const { sent, transport } = recordingTransport();
    await database.db.transaction(async (tx) => {
      // Another drain is in the middle of claiming the two highest-priority rows.
      await tx
        .select({ id: emailOutbox.id })
        .from(emailOutbox)
        .orderBy(emailOutbox.dedupeKey)
        .limit(2)
        .for("update");
      const blocked = new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error("the drain waited for locked rows")), 3_000),
      );
      const summary = await Promise.race([drainOutbox({ limit: 4, now, transport }), blocked]);
      expect(summary.sent).toBe(2);
    });
    expect(sent.map((message) => message.to).sort()).toEqual([
      "card:2@example.test",
      "card:3@example.test",
    ]);
  });

  test("sends email queued since freshSince first, ahead of an older backlog", async () => {
    for (let index = 0; index < 3; index++) await queue(`card:old-${index}`);
    await database.db.update(emailOutbox).set({ createdAt: new Date("2026-02-28T09:00:00.000Z") });
    // Between the backlog and the rows queued below (the database clock sets createdAt).
    const freshSince = new Date("2026-02-28T12:00:00.000Z");
    await queue("reminder:fresh", "reminder");
    await queue("notice:fresh", "notice");
    const { sent, transport } = recordingTransport();
    const summary = await drainOutbox({ limit: 3, now, transport, freshSince });
    expect(summary).toMatchObject({ processed: 3, sent: 3 });
    // Fresh rows by priority, then the oldest backlog row with the slot left.
    expect(sent.map((message) => message.to)).toEqual([
      "notice:fresh@example.test",
      "reminder:fresh@example.test",
      "card:old-0@example.test",
    ]);
  });

  test("sends by priority within the budget left after the code reserve", async () => {
    await queue("reminder:1", "reminder");
    await queue("notice:1", "notice");
    await queue("card:1", "card");
    await setSentToday(68); // 100 a day, 30 reserved: 2 queued sends left
    const { sent, transport } = recordingTransport();
    const summary = await drainOutbox({ limit: 10, now, transport });
    expect(summary).toMatchObject({ processed: 2, sent: 2 });
    expect(sent.map((message) => message.to)).toEqual([
      "card:1@example.test",
      "notice:1@example.test",
    ]);
    expect((await outboxRows()).find((row) => row.dedupeKey === "reminder:1")).toMatchObject({
      status: "queued",
      attempts: 0,
    });
    expect(await sentToday()).toBe(70);
  });

  test("queued email waits once only the code reserve is left, while a code still goes", async () => {
    await queue("card:1");
    await setSentToday(95);
    const { sent, transport } = recordingTransport();
    expect(await drainOutbox({ limit: 10, now, transport })).toMatchObject({ processed: 0 });
    expect(sent).toHaveLength(0);
    expect(
      await sendNow("verification-code", "a@example.test", code, "fr", { transport, now }),
    ).toEqual({ status: "sent" });
    expect(sent).toHaveLength(1);
    expect(await sentToday()).toBe(96);
  });

  test("the daily limit is never exceeded, even by concurrent codes", async () => {
    await setSentToday(97);
    const { sent, transport } = recordingTransport({ status: "sent" }, 10);
    const results = await Promise.all(
      Array.from({ length: 6 }, (_, index) =>
        sendNow("verification-code", `p${index}@example.test`, code, "fr", { transport, now }),
      ),
    );
    expect(results.filter((result) => result.status === "sent")).toHaveLength(3);
    expect(results.filter((result) => result.status === "budget_exhausted")).toHaveLength(3);
    expect(sent).toHaveLength(3);
    expect(await sentToday()).toBe(100);
  });

  test("a provider outage does not throw: the row stays queued and the send is refunded", async () => {
    await queue("card:1");
    const outage = recordingTransport({
      status: "failed",
      kind: "retryable",
      reason: "http_503_service_unavailable",
    });
    const summary = await drainOutbox({ limit: 5, now, transport: outage.transport });
    expect(summary).toMatchObject({ processed: 1, retried: 1, sent: 0 });
    const [row] = await outboxRows();
    expect(row).toMatchObject({
      status: "queued",
      attempts: 1,
      lastError: "http_503_service_unavailable",
      sendAfter: new Date(now.getTime() + 60_000),
    });
    expect(await sentToday()).toBe(0);

    const throwing: Transport = () => Promise.reject(new Error("socket hang up"));
    await expect(
      drainOutbox({ limit: 5, now: new Date(now.getTime() + 120_000), transport: throwing }),
    ).resolves.toMatchObject({ retried: 1 });
    expect((await outboxRows())[0]).toMatchObject({ status: "queued", attempts: 2 });
  });

  test("a refused email is marked failed at once; the fifth failure is final", async () => {
    await queue("card:refused");
    await queue("card:tired");
    await database.db
      .update(emailOutbox)
      .set({ attempts: 4 })
      .where(eq(emailOutbox.dedupeKey, "card:tired"));
    const refusing: Transport = async (message) =>
      message.to.startsWith("card:refused")
        ? { status: "failed", kind: "permanent", reason: "http_422_invalid_parameter" }
        : { status: "failed", kind: "retryable", reason: "timeout" };
    await drainOutbox({ limit: 5, now, transport: refusing });
    expect(await outboxRows()).toMatchObject([
      { dedupeKey: "card:refused", status: "failed", attempts: 1 },
      { dedupeKey: "card:tired", status: "failed", attempts: 5, lastError: "timeout" },
    ]);
  });

  test("rows not yet due are left alone", async () => {
    await enqueue(applicationDb, "verification-code", "later@example.test", code, {
      locale: "en",
      priority: "reminder",
      dedupeKey: "reminder:later",
      sendAfter: new Date(now.getTime() + 3_600_000),
    });
    const { sent, transport } = recordingTransport();
    await drainOutbox({ limit: 5, now, transport });
    expect(sent).toHaveLength(0);
  });

  test("sent email is rendered in the row's locale with an idempotency key", async () => {
    await enqueue(applicationDb, "verification-code", "a@example.test", code, {
      locale: "ar",
      priority: "card",
      dedupeKey: "card:ar",
      sendAfter: now,
    });
    const { sent, transport } = recordingTransport();
    await drainOutbox({ limit: 1, now, transport });
    expect(sent[0]?.html).toMatch(/<html[^>]*dir="rtl"/);
    expect(sent[0]?.idempotencyKey).toMatch(/^outbox-[0-9a-f-]{36}$/);
  });
});

describe("sendNow and the test mailbox", () => {
  test("development and test capture the code in the test mailbox", async () => {
    expect(await sendNow("verification-code", "Person@Example.test", code, "fr", { now })).toEqual({
      status: "sent",
    });
    const [captured] = await database.db.select().from(testMailbox);
    expect(captured).toMatchObject({
      toAddress: "person@example.test",
      template: "verification-code",
      subject: "482 913 est votre code Events.mr",
      payload: code,
    });
    expect(captured?.textBody).toContain("482 913");
  });
  for (const locale of ["fr", "ar", "en"] as const) {
    test(`captures the localized code subject and body in the mailbox (${locale})`, async () => {
      expect(
        await sendNow("verification-code", "person@example.test", code, locale, { now }),
      ).toEqual({ status: "sent" });
      const [captured] = await database.db.select().from(testMailbox);
      expect(captured?.subject).toContain("482 913");
      expect(captured?.textBody).toContain("482 913");
      expect(captured?.textBody.trimStart().startsWith("482 913")).toBe(true);
      expect(captured?.textBody).not.toMatch(/[٠-٩]/);
    });
  }
});

describe("logs", () => {
  test("no recipient, code or body is written to the logs", async () => {
    const lines: string[] = [];
    for (const method of ["log", "info", "warn", "error"] as const) {
      vi.spyOn(console, method).mockImplementation((...args: unknown[]) => {
        lines.push(args.map(String).join(" "));
      });
    }
    await queue("card:1", "card", "secret-person@example.test");
    const failing = recordingTransport({ status: "failed", kind: "retryable", reason: "network" });
    await drainOutbox({ limit: 5, now, transport: failing.transport });
    await sendNow("verification-code", "secret-person@example.test", code, "fr", {
      transport: failing.transport,
      now,
    });
    await sendNow("verification-code", "secret-person@example.test", code, "fr", {
      transport: () => Promise.reject(new Error("secret-person@example.test 482913")),
      now,
    });
    expect(lines.length).toBeGreaterThan(0);
    const output = lines.join("\n");
    expect(output).not.toContain("secret-person");
    expect(output).not.toContain("482913");
    expect(output).not.toContain("482 913");
  });
});
