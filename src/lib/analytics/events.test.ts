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
