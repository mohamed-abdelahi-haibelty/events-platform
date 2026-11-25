import { createHmac } from "node:crypto";
import { afterEach, expect, test, vi } from "vitest";

import type { Transaction } from "@/db";

import { writeAudit, type AuditEntry } from "./audit";

const { requestHeaders, authSecret, originSecret } = vi.hoisted(() => ({
  requestHeaders: vi.fn(),
  authSecret: "example-auth-signing-value".repeat(2),
  originSecret: "example-private-origin-marker".repeat(3),
}));

vi.mock("next/headers", () => ({ headers: requestHeaders }));
vi.mock("@/lib/env", () => ({
  serverEnv: {
    APP_ENV: "production",
    BETTER_AUTH_SECRET: authSecret,
    CLOUDFLARE_ORIGIN_SECRET: originSecret,
  },
}));

const eventId = "019ca0e7-85a0-7c11-ae21-f0f58f4da001";
const entry: AuditEntry = {
  actorId: "019ca0e7-85a0-7c11-ae21-f0f58f4da002",
  actorRole: "admin",
  action: "event.published",
  entityType: "event",
  entityId: eventId,
};

function transaction() {
  const values = vi.fn().mockResolvedValue(undefined);
  const tx = { insert: () => ({ values }) } as unknown as Transaction;
  return { tx, values };
}

afterEach(() => {
  vi.unstubAllEnvs();
  requestHeaders.mockReset();
});

test("audit writes store a namespaced HMAC of the Cloudflare visitor address", async () => {
  vi.stubEnv("VERCEL", "1");
  const address = "2001:db8::50";
  requestHeaders.mockResolvedValue(
    new Headers({
      "cf-connecting-ip": address,
      "x-events-edge": originSecret,
      "x-vercel-forwarded-for": "192.0.2.20",
    }),
  );
  const { tx, values } = transaction();

  await writeAudit(tx, entry);

  expect(values).toHaveBeenCalledWith({
    ...entry,
    metadata: {},
    ipHash: createHmac("sha256", authSecret).update(`audit-ip:${address}`).digest("hex"),
  });
});

test("system audit writes do not require a request or an IP", async () => {
  vi.stubEnv("VERCEL", "1");
  const { tx, values } = transaction();
  await writeAudit(tx, { ...entry, actorId: null, actorRole: "system" });
  expect(requestHeaders).not.toHaveBeenCalled();
  expect(values.mock.calls[0]?.[0]).not.toHaveProperty("ipHash");
});
