// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";

import { beforeSendAnalytics, initializeAnalytics } from "./posthog";
import { track } from "./track";

afterEach(() => {
  Reflect.deleteProperty(navigator, "doNotTrack");
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetModules();
});

async function enabledAnalytics() {
  vi.stubEnv("NEXT_PUBLIC_APP_ENV", "preview");
  vi.stubEnv("NEXT_PUBLIC_POSTHOG_KEY", "phc_test");
  vi.stubEnv("NEXT_PUBLIC_POSTHOG_HOST", "https://telemetry.example.com");
  const fetch = vi.fn(() => Promise.resolve(new Response("{}")));
  vi.stubGlobal("fetch", fetch);
  vi.resetModules();
  const analytics = await import("./posthog");
  const tracking = await import("./track");
  return { fetch, ...analytics, ...tracking };
}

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
    initializeAnalytics();
    expect(track("$pageview", { route: "/", locale: "fr" })).toBe(false);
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
    initializeAnalytics();
    expect(track("$pageview", { route: "/", locale: "fr" })).toBe(false);
  });

  it("posts only the declared, anonymous properties to the capture API", async () => {
    const { fetch, initializeAnalytics, track } = await enabledAnalytics();
    initializeAnalytics();
    expect(track("$pageview", { route: "/contact", locale: "ar" })).toBe(true);
    expect(
      track("web_vital", { route: "/", locale: "ar", name: "LCP", value: 1200, rating: "good" }),
    ).toBe(true);
    expect(fetch).toHaveBeenCalledTimes(2);
    const [url, init] = fetch.mock.calls[0] as unknown as [URL, RequestInit];
    expect(String(url)).toBe("https://telemetry.example.com/batch/");
    expect(init).toMatchObject({ method: "POST", keepalive: true, credentials: "omit" });
    const body = JSON.parse(String(init.body)) as {
      api_key: string;
      batch: { uuid: string; event: string; properties: Record<string, unknown> }[];
    };
    expect(body.api_key).toBe("phc_test");
    expect(body.batch).toHaveLength(1);
    const [event] = body.batch;
    expect(event?.event).toBe("$pageview");
    expect(Object.keys(event?.properties ?? {}).sort()).toEqual(
      [
        "$geoip_disable",
        "$process_person_profile",
        "distinct_id",
        "environment",
        "locale",
        "release",
        "route",
        "token",
      ].sort(),
    );
    const second = JSON.parse(
      String((fetch.mock.calls[1] as unknown as [URL, RequestInit])[1].body),
    ) as {
      batch: { uuid: string; properties: { distinct_id: string } }[];
    };
    // One anonymous identity per document, a fresh id per event.
    expect(second.batch[0]?.properties.distinct_id).toBe(event?.properties.distinct_id);
    expect(second.batch[0]?.uuid).not.toBe(event?.uuid);
  });

  it("stops sending when Do Not Track is turned on after initialisation", async () => {
    const { fetch, initializeAnalytics, track } = await enabledAnalytics();
    initializeAnalytics();
    Object.defineProperty(navigator, "doNotTrack", { configurable: true, value: "1" });
    track("$pageview", { route: "/", locale: "fr" });
    expect(fetch).not.toHaveBeenCalled();
  });
});
