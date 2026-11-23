import { describe, expect, it } from "vitest";

import { SESSION_HEADER } from "@/lib/pwa/protocol";
import {
  canExplicitlyCache,
  cardImageUrls,
  classifyRequest,
  isCacheablePageResponse,
  routerNavigationPage,
  type RequestFacts,
} from "./routes";

const ORIGIN = "https://events.example";

function request(path: string, init: Partial<Omit<RequestFacts, "url">> = {}): RequestFacts {
  return {
    url: new URL(path, ORIGIN),
    method: "GET",
    mode: "no-cors",
    headers: new Headers(),
    ...init,
  };
}
const navigate = (path: string) => request(path, { mode: "navigate" });
const classify = (facts: RequestFacts) => classifyRequest(facts, ORIGIN);

describe("classifyRequest", () => {
  it.each([
    "/_next/static/chunks/03k2s6zko9jqa.css",
    "/_next/static/chunks/0a1b2c.js",
    "/_next/static/media/thmanyahsans_Regular-s.39kuyui04dn2r.woff2",
  ])("treats the hashed build asset %s as static", (path) => {
    expect(classify(request(path))).toBe("static");
  });

  it.each([
    "/icons/icon-192.png",
    "/brand/logo.svg",
    "/screenshots/home-narrow.png",
    "/apple-icon.png",
    "/icon.svg",
    "/favicon.ico",
  ])("treats %s as an icon", (path) => {
    expect(classify(request(path))).toBe("icon");
  });

  it("treats Cloudinary images as images, and nothing else from Cloudinary", () => {
    expect(
      classify(request("https://res.cloudinary.com/demo/image/upload/t_card/f_auto/prod/cover/a")),
    ).toBe("image");
    expect(classify(request("https://res.cloudinary.com/demo/raw/upload/doc.pdf"))).toBe(
      "network-only",
    );
    expect(classify(request("https://api.cloudinary.com/v1_1/demo/image/upload"))).toBe(
      "network-only",
    );
  });

  it.each([
    "/fr",
    "/ar",
    "/en",
    "/fr/evenements",
    "/fr/evenements?view=for-you",
    "/ar/events/conference-demo",
    "/fr/organisateurs/agence",
    "/fr/a-propos",
    "/en/events/city/nouakchott",
  ])("caches the public page navigation %s network-first", (path) => {
    expect(classify(navigate(path))).toBe("public-page");
  });

  it.each([
    "/launch?source=pwa",
    "/fr/launch?source=pwa",
    "/fr/profil",
    "/fr/profil/interets",
    "/ar/profile",
    "/fr/inscriptions",
    "/en/registrations",
    "/fr/bienvenue",
    "/fr/organizer",
    "/fr/organizer/events",
    "/ar/admin",
    "/fr/scan",
    "/fr/connexion",
    "/ar/sign-in",
    "/en/sign-in?next=%2Fen%2Fprofile",
    "/fr/dev/ui",
    "/fr/cards/abc",
    "/fr/carte/abc",
    "/ar/cards/abc",
  ])("never caches the signed-in or authentication navigation %s", (path) => {
    expect(classify(navigate(path))).toBe("private-page");
  });

  it.each(["/api/health", "/api/auth/get-session", "/api/events/demo/ics", "/api"])(
    "never caches the API request %s",
    (path) => {
      expect(classify(request(path))).toBe("network-only");
      expect(classify(navigate(path))).toBe("network-only");
    },
  );

  it("never caches Server Actions or other non-GET requests", () => {
    expect(
      classify(
        request("/fr/profil", {
          method: "POST",
          headers: new Headers({ "next-action": "7f00aa" }),
        }),
      ),
    ).toBe("network-only");
    expect(classify(request("/fr", { headers: new Headers({ "next-action": "7f00aa" }) }))).toBe(
      "network-only",
    );
    expect(classify(request("/_next/static/chunks/a.js", { method: "HEAD" }))).toBe("network-only");
  });

  it("leaves router data requests, other origins and unknown files to the network", () => {
    expect(
      classify(request("/fr/evenements?_rsc=1x2", { headers: new Headers({ rsc: "1" }) })),
    ).toBe("network-only");
    expect(classify(request("https://eu.i.posthog.com/batch/"))).toBe("network-only");
    expect(classify(request("/manifest.webmanifest"))).toBe("network-only");
    expect(classify(request("/sw.js"))).toBe("network-only");
    expect(classify(request("/og-default.jpg"))).toBe("network-only");
  });
});

describe("isCacheablePageResponse", () => {
  const response = (init: { status?: number; headers?: HeadersInit; redirected?: boolean }) => ({
    status: init.status ?? 200,
    type: "basic" as ResponseType,
    redirected: init.redirected ?? false,
    headers: new Headers(init.headers),
  });

  it("stores a successful anonymous page, whatever its browser cache headers", () => {
    expect(
      isCacheablePageResponse(
        response({ headers: { "cache-control": "private, no-cache, no-store, max-age=0" } }),
      ),
    ).toBe(true);
  });

  it("never stores a page rendered for a request with a session", () => {
    expect(isCacheablePageResponse(response({ headers: { [SESSION_HEADER]: "1" } }))).toBe(false);
  });

  it("never stores errors, redirects or opaque responses", () => {
    expect(isCacheablePageResponse(response({ status: 404 }))).toBe(false);
    expect(isCacheablePageResponse(response({ status: 500 }))).toBe(false);
    expect(isCacheablePageResponse(response({ redirected: true }))).toBe(false);
    expect(isCacheablePageResponse({ ...response({}), type: "opaqueredirect" })).toBe(false);
  });
});

describe("routerNavigationPage", () => {
  const data = (path: string, headers: Record<string, string>) =>
    routerNavigationPage(request(path, { mode: "cors", headers: new Headers(headers) }), ORIGIN);

  it("gives the page address of a client-side navigation to a public page", () => {
    expect(data("/fr/evenements/forum?_rsc=Qi-YU3", { rsc: "1" })).toBe(
      `${ORIGIN}/fr/evenements/forum`,
    );
    expect(data("/fr/evenements?view=for-you&_rsc=abc", { rsc: "1" })).toBe(
      `${ORIGIN}/fr/evenements?view=for-you`,
    );
  });

  it("ignores prefetches, private pages, the API and ordinary requests", () => {
    expect(data("/fr/contact?_rsc=a", { rsc: "1", "next-router-prefetch": "1" })).toBeNull();
    expect(data("/fr/profil?_rsc=a", { rsc: "1" })).toBeNull();
    expect(data("/fr/connexion?_rsc=a", { rsc: "1" })).toBeNull();
    expect(data("/api/health", { rsc: "1" })).toBeNull();
    expect(data("/fr/evenements", {})).toBeNull();
    expect(routerNavigationPage(navigate("/fr/evenements"), ORIGIN)).toBeNull();
  });
});

it("refuses explicit offline caching for scanner documents and API responses", () => {
  expect(canExplicitlyCache("/fr/scan")).toBe(false);
  expect(canExplicitlyCache("/ar/scan/event-id")).toBe(false);
  expect(canExplicitlyCache("/api/scan/event-id/manifest")).toBe(false);
  expect(canExplicitlyCache("/fr/carte/card-token")).toBe(true);
});

it("primes only the fixed artwork and logo variants from a card", () => {
  const cdn = "https://res.cloudinary.com/example/image/upload";
  const artwork = `${cdn}/t_cover_card/f_auto/dev/card_artwork/card`;
  const logo = `${cdn}/t_logo_small/f_auto/dev/organizer_logo/logo`;
  const cover = `${cdn}/t_cover_card/f_auto/dev/event_cover/cover`;
  expect(
    cardImageUrls(
      `<img src="${artwork}" srcset="${artwork} 400w, ${logo} 96w"><img src="${cover}">`,
    ),
  ).toEqual([artwork, logo]);
});
