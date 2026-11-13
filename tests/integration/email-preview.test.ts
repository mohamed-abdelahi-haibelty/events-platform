import { afterAll, beforeEach, expect, inject, test, vi } from "vitest";

import { createTestDatabase, getTestDatabaseUrl } from "../helpers/db";
import { emailDailyUsage, emailOutbox } from "@/db/schema/email";
import type { EmailMessage, Transport } from "@/lib/email/provider";

vi.mock("server-only", () => ({}));
const database = createTestDatabase(inject("databaseName"));
const testUrl = new URL(getTestDatabaseUrl());
testUrl.pathname = `/${inject("databaseName")}`;
vi.stubEnv("DATABASE_URL", testUrl.toString());
vi.stubEnv("APP_ENV", "preview");
vi.stubEnv("E2E_TEST_MODE", "");
vi.stubEnv("EMAIL_ALLOWLIST", "owner@example.test, tester@example.test");
const { db: applicationDb } = await import("@/db");
const { enqueue, drainOutbox } = await import("@/lib/email/outbox");
const { sendNow } = await import("@/lib/email/send-now");

beforeEach(() => database.reset());
afterAll(() => Promise.all([database.close(), applicationDb.$client.end()]));

const now = new Date("2026-03-01T10:00:00.000Z");
const code = { code: "123456", expiresInMinutes: 10 };

function recordingTransport() {
  const sent: EmailMessage[] = [];
  const transport: Transport = async (message) => {
    sent.push(message);
    return { status: "sent" };
  };
  return { sent, transport };
}

test("preview never emails an address outside the allow-list", async () => {
  const { sent, transport } = recordingTransport();
  for (const to of ["owner@example.test", "stranger@example.test"]) {
    await enqueue(applicationDb, "verification-code", to, code, {
      locale: "fr",
      priority: "card",
      dedupeKey: `card:${to}`,
      sendAfter: now,
    });
  }
  expect(await drainOutbox({ limit: 5, now, transport })).toMatchObject({
    sent: 1,
    suppressed: 1,
  });
  expect(
    await sendNow("verification-code", "stranger@example.test", code, "fr", { transport, now }),
  ).toEqual({ status: "suppressed" });
  expect(
    await sendNow("verification-code", "Tester@Example.test", code, "fr", { transport, now }),
  ).toEqual({ status: "sent" });

  expect(sent.map((message) => message.to)).toEqual(["owner@example.test", "Tester@Example.test"]);
  const rows = await database.db
    .select({ to: emailOutbox.toAddress, status: emailOutbox.status })
    .from(emailOutbox)
    .orderBy(emailOutbox.toAddress);
  expect(rows).toEqual([
    { to: "owner@example.test", status: "sent" },
    { to: "stranger@example.test", status: "suppressed" },
  ]);
  // Suppressed email does not use the budget.
  const [usage] = await database.db.select().from(emailDailyUsage);
  expect(usage?.sentCount).toBe(2);
});
