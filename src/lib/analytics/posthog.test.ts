// @vitest-environment jsdom
import posthog from "posthog-js/dist/module.slim.no-external";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("posthog-js/dist/module.slim.no-external", () => ({
  default: { init: vi.fn(), capture: vi.fn() },
}));

import { beforeSendAnalytics, initializeAnalytics } from "./posthog";

afterEach(() => {
  Reflect.deleteProperty(navigator, "doNotTrack");
});

describe("PostHog privacy boundary", () => {
  it("removes SDK-added URLs, page titles, referrers, people and undeclared properties", () => {
    const result = beforeSendAnalytics({
      uuid: "0195b098-2a63-7000-8000-000000000001",
      event: "$pageview",
      $set: { email: "sara@example.com" },
      properties: {
        distinct_id: "0195b098-2a63-7000-8000-000000000002",
        route: "/profile",
        locale: "fr",
        $current_url: "https://example.com/fr/profil?token=secret",
        $referrer: "https://example.com/sara@example.com",
        $title: "Sara",
        $ip: "1.2.3.4",
        email: "sara@example.com",
        body: "Sara",
        token: "untrusted",
      },
    });
    expect(result).toMatchObject({
      event: "$pageview",
      properties: {
        route: "/profile",
        locale: "fr",
        $process_person_profile: false,
        $geoip_disable: true,
      },
    });
    for (const value of [
      "Sara",
      "sara@example.com",
      "secret",
      "untrusted",
      "1.2.3.4",
      "$set",
      "$current_url",
      "$referrer",
    ]) {
      expect(JSON.stringify(result)).not.toContain(value);
    }
    expect(
      beforeSendAnalytics({
        uuid: "0195b098-2a63-7000-8000-000000000001",
        event: "$autocapture",
        properties: {},
      }),
    ).toBeNull();
    expect(
      beforeSendAnalytics({
        uuid: "0195b098-2a63-7000-8000-000000000001",
        event: "$pageview",
        properties: { route: "/", locale: "fr", distinct_id: "sara@example.com" },
      }),
    ).toBeNull();
  });

  it("does not initialise or send when Do Not Track is enabled", () => {
    Object.defineProperty(navigator, "doNotTrack", { configurable: true, value: "1" });
    const init = vi.spyOn(posthog, "init");
    initializeAnalytics();
    expect(init).not.toHaveBeenCalled();
    expect(
      beforeSendAnalytics({
        uuid: "0195b098-2a63-7000-8000-000000000001",
        event: "$pageview",
        properties: {
          route: "/",
          locale: "fr",
          distinct_id: "0195b098-2a63-7000-8000-000000000002",
        },
      }),
    ).toBeNull();
  });

  it("does not initialise analytics in local development or tests", () => {
    const init = vi.spyOn(posthog, "init");
    initializeAnalytics();
    expect(init).not.toHaveBeenCalled();
  });
});
