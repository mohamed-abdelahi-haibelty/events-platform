import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { profileSchema } from "./schemas";

const valid = {
  firstName: "Sara",
  lastName: "Al Harbi",
  birthDate: "1998-09-05",
  phone: "22 12 34 56",
  cityId: "019a77bc-0800-7000-8000-000000000001",
};
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-11-14T12:00:00Z"));
});
afterEach(() => vi.useRealTimers());
test.each(["22123456", "0022222123456", "+22222123456", "+222 22 12 34 56"])(
  "normalises %s to E.164",
  (phone) => {
    expect(profileSchema.parse({ ...valid, phone }).phone).toBe("+22222123456");
  },
);
test.each(["123", "call 22123456", "+22200000000", "", "+22222123456 ext 1"])(
  "rejects invalid phone %s",
  (phone) => {
    expect(profileSchema.safeParse({ ...valid, phone }).success).toBe(false);
  },
);
test.each(["Sara", "Éléonore", "مُحَمَّد", "عبد الله", "O’Neill", "Anne-Marie"])(
  "accepts name %s",
  (firstName) => {
    expect(profileSchema.safeParse({ ...valid, firstName }).success).toBe(true);
  },
);
test.each([" ", "Sara42", "<script>", "a".repeat(81), "-", "\u0301"])(
  "rejects invalid names",
  (firstName) => {
    expect(profileSchema.safeParse({ ...valid, firstName }).success).toBe(false);
  },
);
test.each(["2013-11-14", "1905-11-15", "1906-11-14", "2000-02-29"])(
  "accepts real dates in the inclusive 13–120 age range: %s",
  (birthDate) => {
    expect(profileSchema.safeParse({ ...valid, birthDate }).success).toBe(true);
  },
);
test.each(["2013-11-15", "1905-11-14", "2001-02-29", "2020-02-30", "2027-01-01", "14/11/2000", ""])(
  "rejects invalid date or age: %s",
  (birthDate) => {
    expect(profileSchema.safeParse({ ...valid, birthDate }).success).toBe(false);
  },
);
test("requires a city id and strips identity/email/completion fields", () => {
  expect(profileSchema.safeParse({ ...valid, cityId: "" }).success).toBe(false);
  expect(
    profileSchema.parse({
      ...valid,
      userId: "other",
      email: "other@example.test",
      profileCompletedAt: "now",
    }),
  ).toEqual({ ...valid, phone: "+22222123456" });
});
