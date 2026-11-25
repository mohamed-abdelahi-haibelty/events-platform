import type * as RateLimit from "@/lib/rate-limit";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
const { consume } = vi.hoisted(() => ({ consume: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/db", () => ({ db: {} }));
vi.mock("@/lib/env", () => ({
  serverEnv: {
    APP_ENV: "production",
    BETTER_AUTH_SECRET: "test-secret-with-at-least-32-characters",
    CLOUDFLARE_ORIGIN_SECRET: "example-private-origin-marker".repeat(3),
  },
}));
vi.mock("@/lib/rate-limit", async (original) => ({
  ...(await original<typeof RateLimit>()),
  consumeRateLimit: consume,
}));
import { clientAddress } from "@/lib/client-address";
import { allowCodeRequest, allowCodeVerification } from "./request-protection";
beforeEach(() => {
  consume.mockReset();
  consume.mockResolvedValue({ allowed: true });
});
test("requests consume distinct hashed IP, cooldown and email budgets", async () => {
  expect(
    await allowCodeRequest(
      "person@example.test",
      new Headers({ "x-forwarded-for": "192.0.2.1" }),
      async () => true,
    ),
  ).toEqual({ ok: true, value: undefined });
  expect(consume.mock.calls.map((call) => call[1])).toMatchObject([
    expect.stringMatching(/^otp-ip:[a-f0-9]{64}$/),
    expect.stringMatching(/^otp-cooldown:[a-f0-9]{64}$/),
    expect.stringMatching(/^otp-email:[a-f0-9]{64}$/),
  ]);
  expect(JSON.stringify(consume.mock.calls)).not.toContain("person@example.test");
  expect(JSON.stringify(consume.mock.calls)).not.toContain("192.0.2.1");
});
test.each([0, 1, 2])("an exhausted budget at position %s stops the request", async (position) => {
  for (let i = 0; i < position; i++) consume.mockResolvedValueOnce({ allowed: true });
  consume.mockResolvedValueOnce({ allowed: false });
  expect(await allowCodeRequest("person@example.test", new Headers(), async () => true)).toEqual({
    ok: false,
    code: "RATE_LIMITED",
  });
  expect(consume).toHaveBeenCalledTimes(position + 1);
});

test("a failed bot check cannot consume the target email budget", async () => {
  expect(await allowCodeRequest("person@example.test", new Headers(), async () => false)).toEqual({
    ok: false,
    code: "BOT_CHECK_FAILED",
  });
  expect(consume).toHaveBeenCalledTimes(1);
});

test("verification has a separate bounded IP budget", async () => {
  consume.mockResolvedValueOnce({ allowed: false });
  expect(await allowCodeVerification(new Headers())).toBe(false);
  expect(consume).toHaveBeenCalledWith({}, expect.stringMatching(/^otp-verify-ip:/), 30, 60);
});

afterEach(() => vi.unstubAllEnvs());

test.each([
  ["authenticated Cloudflare IPv4", "192.0.2.50", "valid", "192.0.2.50"],
  ["authenticated Cloudflare IPv6", "2001:db8::50", "valid", "2001:db8::50"],
  ["unauthenticated Cloudflare header", "192.0.2.50", undefined, "192.0.2.20"],
  ["invalid origin proof", "192.0.2.50", "invalid", "192.0.2.20"],
  ["ambiguous Cloudflare address", "192.0.2.50, 192.0.2.51", "valid", "192.0.2.20"],
])("%s uses the expected IP", (_name, cloudflareIp, proof, expected) => {
  vi.stubEnv("VERCEL", "1");
  const headers = new Headers({
    "cf-connecting-ip": cloudflareIp,
    "x-vercel-forwarded-for": "192.0.2.20",
    "x-forwarded-for": "192.0.2.99",
  });
  if (proof) {
    headers.set(
      "x-events-edge",
      proof === "valid" ? "example-private-origin-marker".repeat(3) : proof,
    );
  }
  expect(clientAddress(headers)).toBe(expected);
});

test("Vercel without a platform address ignores visitor forwarding headers", () => {
  vi.stubEnv("VERCEL", "1");
  expect(
    clientAddress(
      new Headers({
        "cf-connecting-ip": "192.0.2.50",
        "x-forwarded-for": "192.0.2.99",
      }),
    ),
  ).toBe("unknown");
});
