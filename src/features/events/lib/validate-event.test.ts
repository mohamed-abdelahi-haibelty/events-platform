import { expect, test } from "vitest";
import type { EventValidation } from "../schemas";
import { validateEvent } from "./validate-event";
const start = new Date("2026-11-20T10:00Z");
const end = new Date("2026-11-20T18:00Z");
const base: EventValidation = {
  startsAt: start,
  endsAt: end,
  timezone: "Africa/Nouakchott",
  entryType: "free",
  capacity: null,
  registeredCount: 0,
  registrationOpensAt: null,
  registrationClosesAt: null,
  ctaMode: "register",
  ctaUrl: null,
  translations: [{ locale: "fr", title: "Forum" }],
  days: [{ dayDate: "2026-11-20", startsAt: start, endsAt: end }],
};
test("accepts valid free unlimited, paid with capacity, and every CTA mode", () => {
  expect(validateEvent(base)).toEqual([]);
  expect(validateEvent({ ...base, entryType: "paid", capacity: 10 })).toEqual([]);
  for (const ctaMode of ["external_link", "contact", "none"] as const)
    expect(
      validateEvent({
        ...base,
        ctaMode,
        ctaUrl: ctaMode === "external_link" ? "https://example.test" : null,
      }),
    ).toEqual([]);
});
for (const [code, patch] of [
  ["invalid_input", { capacity: 0 }],
  ["invalid_input", { capacity: -1 }],
  ["invalid_input", { registeredCount: -1 }],
  ["invalid_input", { startsAt: new Date("invalid") }],
  ["invalid_input", { translations: [] }],
  ["invalid_input", { translations: [{ locale: "fr", title: " " }] }],
  ["invalid_input", { days: [] }],
  ["paid_capacity_required", { entryType: "paid" }],
  ["capacity_below_count", { capacity: 1, registeredCount: 2 }],
  ["event_date_order", { endsAt: new Date(start.getTime() - 1) }],
  ["registration_after_end", { registrationClosesAt: new Date(end.getTime() + 1) }],
  ["registration_date_order", { registrationOpensAt: end, registrationClosesAt: start }],
  ["registration_date_order", { registrationOpensAt: end }],
  ["external_url_required", { ctaMode: "external_link" }],
  ["external_url_required", { ctaMode: "external_link", ctaUrl: " " }],
  ["invalid_cta_url", { ctaMode: "external_link", ctaUrl: "http://example.test" }],
  ["invalid_cta_url", { ctaMode: "contact", ctaUrl: "javascript:alert(1)" }],
  ["invalid_timezone", { timezone: "invented/timezone" }],
  [
    "duplicate_locale",
    {
      translations: [
        { locale: "fr", title: "A" },
        { locale: "fr", title: "B" },
      ],
    },
  ],
  ["event_days_mismatch", { days: [{ dayDate: "2026-11-21", startsAt: start, endsAt: end }] }],
  ["event_days_mismatch", { days: [...base.days, ...base.days] }],
  [
    "day_outside_event",
    { days: [{ dayDate: "2026-11-20", startsAt: new Date(start.getTime() - 1), endsAt: end }] },
  ],
  [
    "day_outside_event",
    { days: [{ dayDate: "2026-11-20", startsAt: start, endsAt: new Date(end.getTime() + 1) }] },
  ],
  ["day_date_order", { days: [{ dayDate: "2026-11-20", startsAt: end, endsAt: start }] }],
] satisfies [string, Partial<EventValidation>][])
  test(code + JSON.stringify(patch), () =>
    expect(validateEvent({ ...base, ...patch })).toContain(code),
  );
test("multi-day custom hours stay within each local date and event bounds", () => {
  const event = {
    ...base,
    endsAt: new Date("2026-11-21T18:00Z"),
    days: [
      ...base.days,
      {
        dayDate: "2026-11-21",
        startsAt: new Date("2026-11-21T10:00Z"),
        endsAt: new Date("2026-11-21T18:00Z"),
      },
    ],
  };
  expect(validateEvent(event)).toEqual([]);
  expect(validateEvent({ ...event, days: base.days })).toContain("event_days_mismatch");
  expect(
    validateEvent({
      ...event,
      days: [
        { ...base.days[0], dayDate: "2026-11-20", startsAt: start, endsAt: event.endsAt },
        event.days[1],
      ],
    }),
  ).toContain("day_local_date_mismatch");
});
test("rejects malformed nonempty CTA URLs", () =>
  expect(validateEvent({ ...base, ctaUrl: "not a url" })).toContain("invalid_cta_url"));
