import { expect, test, vi } from "vitest";
import { validateTurnstile } from "./turnstile";

test.each([
  [{ success: true, hostname: "events.example", action: "sign-in" }, true],
  [{ success: false }, false],
  [{ success: true, hostname: "evil.example", action: "sign-in" }, false],
  [{ success: true, hostname: "events.example", action: "other" }, false],
])("validates success, hostname and action", async (body, expected) => {
  const fetcher = vi.fn().mockResolvedValue(Response.json(body));
  expect(
    await validateTurnstile("token", {
      secret: "real-secret",
      hostname: "events.example",
      fetch: fetcher,
    }),
  ).toBe(expected);
});
test("fails closed on an outage", async () => {
  expect(
    await validateTurnstile("token", {
      secret: "real-secret",
      hostname: "events.example",
      fetch: vi.fn().mockRejectedValue(new Error("offline")),
    }),
  ).toBe(false);
});
