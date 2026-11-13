import type * as RateLimit from "@/lib/rate-limit";
import { beforeEach, expect, test, vi } from "vitest";
const { consume } = vi.hoisted(() => ({ consume: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/db", () => ({ db: {} }));
vi.mock("@/lib/env", () => ({
  serverEnv: { BETTER_AUTH_SECRET: "test-secret-with-at-least-32-characters" },
}));
vi.mock("@/lib/rate-limit", async (original) => ({
  ...(await original<typeof RateLimit>()),
  consumeRateLimit: consume,
}));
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
