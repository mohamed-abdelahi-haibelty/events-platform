import { describe, expect, it } from "vitest";

import { routeContext } from "./route";

describe("telemetry route context", () => {
  it.each([
    ["", { route: "unknown" }],
    ["/fr/profil?email=sara@example.com#token", { route: "/profile", locale: "fr" }],
    ["/ar/events", { route: "/events", locale: "ar" }],
    ["/fr/card/private-token", { route: "unknown", locale: "fr" }],
    ["/fr/sara@example.com", { route: "unknown", locale: "fr" }],
    ["/api/health?db=1", { route: "/api/health" }],
  ])("only retains known templates from %s", (path, expected) => {
    expect(routeContext(path)).toEqual(expected);
  });
});
