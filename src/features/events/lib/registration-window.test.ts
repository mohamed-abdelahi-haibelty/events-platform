import { expect, test } from "vitest";
import { getRegistrationState } from "./registration-window";
const time = (value: string) => new Date(`2026-11-20T${value}:00Z`);
const base = {
  status: "published" as const,
  ctaMode: "register" as const,
  startsAt: time("12:00"),
  endsAt: time("18:00"),
  registrationOpensAt: time("08:00"),
  registrationClosesAt: time("10:00"),
  capacity: null,
  registeredCount: 0,
};
for (const [now, window] of [
  ["07:59", "not_open"],
  ["08:00", "open"],
  ["09:00", "open"],
  ["10:00", "open"],
  ["10:01", "closed"],
  ["18:01", "closed"],
] as const) {
  for (const capacity of [null, 10])
    for (const registeredCount of [0, 10]) {
      test(`${now}, capacity ${capacity}, count ${registeredCount}`, () => {
        expect(getRegistrationState({ ...base, capacity, registeredCount }, time(now))).toBe(
          window === "open" && capacity === registeredCount ? "full" : window,
        );
      });
    }
}
for (const status of [
  "draft",
  "submitted",
  "published",
  "rejected",
  "cancelled",
  "archived",
] as const) {
  for (const ctaMode of ["register", "external_link", "contact", "none"] as const) {
    test(`${status}, ${ctaMode}`, () =>
      expect(getRegistrationState({ ...base, status, ctaMode }, time("09:00"))).toBe(
        status === "cancelled"
          ? "cancelled"
          : status !== "published"
            ? "none"
            : ctaMode === "register"
              ? "open"
              : ctaMode === "external_link"
                ? "external"
                : "none",
      ));
  }
}
test("missing window bounds mean no lower bound and closing at event start", () => {
  const event = { ...base, registrationOpensAt: null, registrationClosesAt: null };
  expect(getRegistrationState(event, time("07:00"))).toBe("open");
  expect(getRegistrationState(event, time("12:00"))).toBe("open");
  expect(getRegistrationState(event, time("12:01"))).toBe("closed");
});
test("a registration event always closes after its end", () =>
  expect(
    getRegistrationState({ ...base, registrationClosesAt: time("20:00") }, time("18:01")),
  ).toBe("closed"));
