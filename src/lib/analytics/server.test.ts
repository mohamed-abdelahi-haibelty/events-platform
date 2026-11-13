import { describe, expect, it, vi } from "vitest";

const callbacks = vi.hoisted(() => [] as (() => Promise<void>)[]);
vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({
  after: (callback: () => Promise<void>) => {
    callbacks.push(callback);
  },
}));
vi.mock("../env", () => ({
  publicEnv: {
    NEXT_PUBLIC_POSTHOG_KEY: "phc_public",
    NEXT_PUBLIC_POSTHOG_HOST: "https://eu.i.posthog.com",
  },
  serverEnv: { APP_ENV: "preview" },
  buildInfo: { commitSha: "a".repeat(40) },
}));

import { trackServer } from "./server";

describe("server analytics", () => {
  it("defers capture until after the response and forwards only declared properties", async () => {
    callbacks.length = 0;
    const send = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("ok"));
    expect(trackServer(null, "$pageview", { route: "/contact", locale: "ar" })).toBe(true);
    expect(send).not.toHaveBeenCalled();
    await callbacks[0]?.();
    expect(send).toHaveBeenCalledExactlyOnceWith(
      new URL("https://eu.i.posthog.com/i/v0/e/"),
      expect.objectContaining({
        method: "POST",
        cache: "no-store",
        signal: expect.any(AbortSignal),
      }),
    );
    const request = send.mock.calls[0]?.[1];
    expect(JSON.parse(String(request?.body))).toEqual({
      api_key: "phc_public",
      event: "$pageview",
      distinct_id: expect.stringMatching(/^[\da-f-]{36}$/),
      properties: {
        route: "/contact",
        locale: "ar",
        $process_person_profile: false,
        $geoip_disable: true,
        environment: "preview",
        release: "a".repeat(40),
      },
    });
  });

  it("respects Do Not Track on the server", () => {
    callbacks.length = 0;
    expect(trackServer("1", "$pageview", { route: "/", locale: "fr" })).toBe(false);
    expect(callbacks).toHaveLength(0);
  });

  it("contains delivery failures without logging request or provider payloads", async () => {
    callbacks.length = 0;
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("private data"));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    trackServer(null, "$pageview", { route: "/", locale: "fr" });
    await expect(callbacks[0]?.()).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("analytics_delivery_failed"));
    expect(warn).not.toHaveBeenCalledWith(expect.stringContaining("private data"));
  });
});
