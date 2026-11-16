import { describe, expect, it } from "vitest";

import { parseEvent } from "./events";
import { track } from "./track";

describe("closed analytics contract", () => {
  it("rejects unknown events, unknown properties and free text at runtime", () => {
    expect(parseEvent("invented", { route: "/", locale: "fr" })).toBeNull();
    expect(
      parseEvent("$pageview", { route: "/", locale: "fr", email: "sara@example.com" }),
    ).toBeNull();
    expect(parseEvent("$pageview", { route: "/card/private-token", locale: "fr" })).toBeNull();
    expect(parseEvent("$pageview", { route: "/", locale: "de" })).toBeNull();
    expect(
      parseEvent("web_vital", {
        route: "/",
        locale: "fr",
        name: "LCP",
        value: Infinity,
        rating: "good",
      }),
    ).toBeNull();
  });

  it("accepts only declared page views and bounded web vitals", () => {
    expect(parseEvent("$pageview", { route: "/profile", locale: "ar" })).toEqual({
      event: "$pageview",
      properties: { route: "/profile", locale: "ar" },
    });
    expect(
      parseEvent("web_vital", {
        route: "/",
        locale: "fr",
        name: "LCP",
        value: 1200,
        rating: "good",
      }),
    ).not.toBeNull();
  });

  it("rejects the same invalid calls at type level and runtime", () => {
    // @ts-expect-error Unknown events must not compile.
    expect(track("invented", {})).toBe(false);
    // @ts-expect-error Personal or undeclared properties must not compile.
    expect(track("$pageview", { route: "/", locale: "fr", email: "sara@example.com" })).toBe(false);
    const unsafeProperties = { route: "/", locale: "fr", email: "sara@example.com" } as const;
    // @ts-expect-error Variables with extra properties must also be rejected.
    expect(track("$pageview", unsafeProperties)).toBe(false);
    // @ts-expect-error Unknown routes must not compile.
    expect(track("$pageview", { route: "/card/private-token", locale: "fr" })).toBe(false);
  });
});

it.each(["sign_in_started", "sign_in_code_sent", "sign_in_completed"])(
  "%s allows only locale and rejects codes and addresses",
  (event) => {
    expect(parseEvent(event, { locale: "ar" })).not.toBeNull();
    expect(parseEvent(event, { locale: "ar", code: "123456" })).toBeNull();
    expect(parseEvent(event, { locale: "ar", email: "private@example.test" })).toBeNull();
  },
);

it("profile analytics accept no personal fields and interests accept only a bounded count", () => {
  expect(parseEvent("profile_completed", {})).not.toBeNull();
  expect(parseEvent("profile_completed", { firstName: "Sara" })).toBeNull();
  expect(parseEvent("interests_saved", { count: 0 })).not.toBeNull();
  expect(parseEvent("interests_saved", { count: 2, domainIds: ["private"] })).toBeNull();
  expect(parseEvent("interests_saved", { count: 501 })).toBeNull();
});

it("calendar analytics carry filter names and card positions, never values or identifiers", () => {
  expect(parseEvent("events_filtered", { filters: ["domain", "city"] })).not.toBeNull();
  expect(parseEvent("events_filtered", { filters: ["humour"] })).toBeNull();
  expect(parseEvent("events_filtered", { filters: ["city"], city: "kiffa" })).toBeNull();
  expect(parseEvent("event_card_clicked", { source: "calendar", position: 3 })).not.toBeNull();
  expect(
    parseEvent("event_card_clicked", { source: "home", position: 0, eventId: "x" }),
  ).toBeNull();
  expect(parseEvent("event_card_clicked", { source: "search", position: 1 })).toBeNull();
});

it("event page analytics carry a channel or method name only, never the event or a URL", () => {
  expect(parseEvent("event_viewed", {})).not.toBeNull();
  expect(parseEvent("event_viewed", { slug: "forum" })).toBeNull();
  expect(parseEvent("event_shared", { channel: "whatsapp" })).not.toBeNull();
  expect(parseEvent("event_shared", { channel: "sms" })).toBeNull();
  expect(parseEvent("event_shared", { channel: "copy", url: "https://hec.example/x" })).toBeNull();
  expect(parseEvent("event_added_to_calendar", { method: "ics" })).not.toBeNull();
  expect(parseEvent("event_added_to_calendar", { method: "yahoo" })).toBeNull();
  expect(parseEvent("organizer_website_clicked", { source: "event" })).not.toBeNull();
  expect(
    parseEvent("organizer_website_clicked", { source: "event", href: "https://x.example" }),
  ).toBeNull();
});

it("rejects fractional, negative, oversized and non-finite numbers and long filter lists", () => {
  expect(parseEvent("interests_saved", { count: 1.5 })).toBeNull();
  expect(parseEvent("interests_saved", { count: -1 })).toBeNull();
  expect(parseEvent("interests_saved", { count: "2" })).toBeNull();
  expect(parseEvent("event_card_clicked", { source: "home", position: 1001 })).toBeNull();
  expect(
    parseEvent("events_filtered", {
      filters: ["domain", "type", "city", "date", "sponsors", "domain"],
    }),
  ).toBeNull();
  expect(
    parseEvent("web_vital", { route: "/", locale: "fr", name: "CLS", value: NaN, rating: "good" }),
  ).toBeNull();
  expect(
    parseEvent("web_vital", { route: "/", locale: "fr", name: "LCP", value: -1, rating: "good" }),
  ).toBeNull();
});

it("registration events carry at most a refusal code", () => {
  expect(parseEvent("registration_completed", {})).not.toBeNull();
  for (const step of [
    "registration_started",
    "registration_profile_completed",
    "registration_submitted",
  ] as const) {
    expect(parseEvent(step, {})).not.toBeNull();
    expect(parseEvent(step, { eventId: "x" })).toBeNull();
  }
  expect(parseEvent("registration_cancelled", {})).not.toBeNull();
  expect(parseEvent("registration_failed", { code: "EVENT_FULL" })).not.toBeNull();
  expect(parseEvent("registration_failed", { code: "UNEXPECTED" })).toBeNull();
  expect(parseEvent("registration_completed", { eventId: "x" })).toBeNull();
  expect(parseEvent("registration_failed", { code: "EVENT_FULL", answer: "x" })).toBeNull();
});
