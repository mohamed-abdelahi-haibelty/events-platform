import { getRedirectUrl, unstable_doesMiddlewareMatch } from "next/experimental/testing/server";
import { NextRequest } from "next/server";
import { describe, expect, test } from "vitest";

import proxy, { config } from "./proxy";

const ORIGIN = "https://events.example";

describe("proxy matcher", () => {
  test.each(["/", "/fr", "/ar/events", "/fr/evenements", "/en/dev/ui", "/apiary", "/dev/ui"])(
    "runs for the page %s",
    (url) => {
      expect(unstable_doesMiddlewareMatch({ config, url })).toBe(true);
    },
  );

  test.each([
    "/api",
    "/api/health",
    "/api/auth/sign-in",
    "/_next/static/chunks/main.js",
    "/_next/image?url=%2Fbrand%2Flogo.svg&w=96&q=75",
    "/_vercel/insights/script.js",
    "/brand/logo.svg",
    "/icon.svg",
    "/favicon.ico",
    "/robots.txt",
    "/sitemap.xml",
    "/sw.js",
    "/manifest.webmanifest",
    "/fonts/inter.woff2",
  ])("never runs for %s", (url) => {
    expect(unstable_doesMiddlewareMatch({ config, url })).toBe(false);
  });
});

async function redirectFor(path: string, headers: Record<string, string> = {}) {
  const response = await proxy(new NextRequest(`${ORIGIN}${path}`, { headers }));
  return getRedirectUrl(response);
}

describe("locale negotiation", () => {
  test("a stored choice wins over the browser language", async () => {
    expect(await redirectFor("/", { cookie: "NEXT_LOCALE=en", "accept-language": "ar" })).toBe(
      `${ORIGIN}/en`,
    );
  });

  test("without a stored choice, the browser language decides", async () => {
    expect(await redirectFor("/", { "accept-language": "ar-MR,ar;q=0.9,fr;q=0.8" })).toBe(
      `${ORIGIN}/ar`,
    );
  });

  test("an unsupported browser language falls back to French", async () => {
    expect(await redirectFor("/", { "accept-language": "de-DE" })).toBe(`${ORIGIN}/fr`);
    expect(await redirectFor("/")).toBe(`${ORIGIN}/fr`);
  });

  test("an unprefixed page keeps its path under the negotiated locale", async () => {
    expect(await redirectFor("/dev/ui", { "accept-language": "en" })).toBe(`${ORIGIN}/en/dev/ui`);
  });

  test("a prefixed page is served as is, whatever the browser language", async () => {
    expect(await redirectFor("/fr", { "accept-language": "ar" })).toBeNull();
  });
});

describe("service-worker session marker", () => {
  const marker = async (cookie?: string) =>
    (
      await proxy(new NextRequest(`${ORIGIN}/fr/evenements`, cookie ? { headers: { cookie } } : {}))
    ).headers.get("x-hec-session");

  test("marks a page requested with a session cookie, so the worker never caches it", async () => {
    expect(await marker("hec.session_token=abc")).toBe("1");
    expect(await marker("__Host-hec.session_token=abc")).toBe("1");
  });

  test("leaves anonymous pages unmarked", async () => {
    expect(await marker()).toBeNull();
    expect(await marker("NEXT_LOCALE=fr")).toBeNull();
  });
});

describe("card pages", () => {
  test.each(["/fr/carte/AbCdEfGhIjKlMnOpQrStUv", "/ar/cards/AbCdEfGhIjKlMnOpQrStUv"])(
    "%s opens without a session, private and never indexed",
    async (path) => {
      const response = await proxy(new NextRequest(`${ORIGIN}${path}`));
      expect(getRedirectUrl(response)).toBeNull();
      expect(response.headers.get("cache-control")).toBe("private, no-store");
      expect(response.headers.get("x-robots-tag")).toBe("noindex, nofollow");
    },
  );
});
