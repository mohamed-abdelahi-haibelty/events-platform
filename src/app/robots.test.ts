import { beforeEach, expect, it, vi } from "vitest";
import robots from "./robots";

const env = vi.hoisted(() => ({
  APP_ENV: "production",
  LAUNCH_ACCESS_KEY: undefined as string | undefined,
}));
vi.mock("@/lib/env", () => ({ serverEnv: env }));
beforeEach(() => {
  env.APP_ENV = "production";
  env.LAUNCH_ACCESS_KEY = undefined;
});
it("blocks private routes without blocking similarly named public organizers", () => {
  const rules = robots().rules;
  expect(Array.isArray(rules)).toBe(false);
  if (Array.isArray(rules)) throw new Error("Expected one robots rule");
  expect(rules.disallow).toEqual(
    expect.arrayContaining([
      "/api/",
      "/fr/profil$",
      "/fr/profil/",
      "/ar/organizer$",
      "/ar/organizer/",
      "/fr/devenir-organisateur$",
    ]),
  );
  expect(rules.disallow).not.toContain("/ar/organizer");
  expect(robots().sitemap).toMatch(/\/sitemap.xml$/);
});
it("disallows the entire preview", () => {
  env.APP_ENV = "preview";
  expect(robots().rules).toEqual({ userAgent: "*", disallow: "/" });
});
it("disallows everything while the pre-launch gate is closed", () => {
  env.LAUNCH_ACCESS_KEY = "k".repeat(40);
  expect(robots().rules).toEqual({ userAgent: "*", disallow: "/" });
});
