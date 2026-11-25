import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

const env = vi.hoisted(() => ({
  APP_ENV: "preview" as string,
  BETTER_AUTH_URL: undefined as string | undefined,
}));
vi.mock("@/lib/env", () => ({ serverEnv: env }));

const { getAuthBaseURL } = await import("./base-url");

describe("getAuthBaseURL", () => {
  beforeEach(() => vi.stubEnv("VERCEL_URL", "events-abc123.vercel.app"));
  afterEach(() => {
    vi.unstubAllEnvs();
    env.APP_ENV = "preview";
    env.BETTER_AUTH_URL = undefined;
  });

  test("a preview without a configured URL uses its deployment address", () => {
    expect(getAuthBaseURL()).toBe("https://events-abc123.vercel.app");
  });

  test("a preview with a configured URL (staging) uses it", () => {
    env.BETTER_AUTH_URL = "https://staging.events.mr/";
    expect(getAuthBaseURL()).toBe("https://staging.events.mr");
  });

  test("production always uses the configured URL", () => {
    env.APP_ENV = "production";
    env.BETTER_AUTH_URL = "https://events.mr";
    expect(getAuthBaseURL()).toBe("https://events.mr");
  });
});
