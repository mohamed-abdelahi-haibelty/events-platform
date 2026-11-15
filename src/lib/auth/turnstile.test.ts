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
      action: "sign-in",
      fetch: fetcher,
    }),
  ).toBe(expected);
});
test("fails closed on an outage", async () => {
  expect(
    await validateTurnstile("token", {
      secret: "real-secret",
      hostname: "events.example",
      action: "sign-in",
      fetch: vi.fn().mockRejectedValue(new Error("offline")),
    }),
  ).toBe(false);
});
test("a token issued for one form is refused by another", async () => {
  const fetcher = vi
    .fn()
    .mockResolvedValue(
      Response.json({ success: true, hostname: "events.example", action: "sign-in" }),
    );
  const options = { secret: "real-secret", hostname: "events.example", fetch: fetcher };
  expect(await validateTurnstile("token", { ...options, action: "organizer-application" })).toBe(
    false,
  );
});
