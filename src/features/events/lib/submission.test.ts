import { describe, expect, test } from "vitest";
import { deriveEventDays } from "./days";
import { missingFields, submissionIssues, type SubmissionCandidate } from "./submission";

const now = new Date("2026-11-16T12:00Z");
const startsAt = new Date("2026-11-28T16:00Z");
const endsAt = new Date("2026-11-28T23:00Z");

const french = {
  locale: "fr" as const,
  title: "Prison Island",
  summary: "Une soirée de jeux d'évasion.",
  description: "Trois heures d'énigmes en équipe.",
};

function complete(overrides: Partial<SubmissionCandidate> = {}): SubmissionCandidate {
  return {
    contentLocale: "fr",
    translations: [french],
    domainId: "0193a0a0-0000-7000-8000-000000000001",
    eventTypeId: "0193a0a0-0000-7000-8000-000000000002",
    cityId: "0193a0a0-0000-7000-8000-000000000003",
    venueName: "Quartier Al Olaya",
    isOnline: false,
    seekingSponsors: false,
    sponsorContactName: null,
    sponsorContactEmail: null,
    startsAt,
    endsAt,
    timezone: "Africa/Nouakchott",
    entryType: "free",
    capacity: null,
    registeredCount: 0,
    registrationOpensAt: null,
    registrationClosesAt: null,
    ctaMode: "register",
    ctaUrl: null,
    days: deriveEventDays(startsAt, endsAt, "Africa/Nouakchott"),
    ...overrides,
  };
}
const translation = (fields: Partial<SubmissionCandidate["translations"][number]>) => [
  { ...french, ...fields },
];

test("a complete event can be submitted", () => {
  expect(submissionIssues(complete(), now)).toEqual([]);
});

describe("each required element missing", () => {
  test.each([
    ["missing_title", { translations: translation({ locale: "ar" }) }],
    ["missing_summary", { translations: translation({ summary: "  " }) }],
    ["missing_description", { translations: translation({ description: null }) }],
    ["missing_domain", { domainId: null }],
    ["missing_type", { eventTypeId: null }],
    ["missing_city", { cityId: null }],
    ["missing_venue", { venueName: null }],
    ["missing_sponsor_contact", { seekingSponsors: true, sponsorContactName: "Awa" }],
    ["starts_in_past", { startsAt: new Date("2026-11-15T16:00Z") }],
  ] as const)("%s", (issue, overrides) => {
    expect(submissionIssues(complete(overrides), now)).toContain(issue);
  });
});

test("an online event needs no venue", () => {
  expect(submissionIssues(complete({ venueName: null, isOnline: true }), now)).toEqual([]);
});

test("the title is required in the content language, not another one", () => {
  expect(
    submissionIssues(
      complete({
        contentLocale: "ar",
        translations: [french, { ...french, locale: "en" }],
      }),
      now,
    ),
  ).toEqual(["missing_title", "missing_summary", "missing_description"]);
});

test("paid entry without capacity", () => {
  expect(submissionIssues(complete({ entryType: "paid", capacity: null }), now)).toContain(
    "paid_capacity_required",
  );
  expect(submissionIssues(complete({ entryType: "paid", capacity: 120 }), now)).toEqual([]);
});

test("registration closing after the end", () => {
  expect(
    submissionIssues(complete({ registrationClosesAt: new Date("2026-11-29T00:00Z") }), now),
  ).toContain("registration_after_end");
  expect(submissionIssues(complete({ registrationClosesAt: endsAt }), now)).toEqual([]);
});

test("capacity lowered below the registered count", () => {
  expect(submissionIssues(complete({ capacity: 10, registeredCount: 11 }), now)).toContain(
    "capacity_below_count",
  );
});

test("each missing item names the field to mark, in the listing's language", () => {
  expect(missingFields(["missing_title", "missing_city", "starts_in_past"], "ar")).toEqual([
    "translations.ar.title",
    "cityId",
  ]);
  expect(missingFields(["missing_sponsor_contact"], "fr")).toEqual([
    "sponsorContactName",
    "sponsorContactEmail",
  ]);
});
