import { describe, expect, it } from "vitest";

import { parsePublicEnv } from "../env";

describe("analytics host routing", () => {
  it("rejects app-origin rewrites and Vercel function hosts", () => {
    for (const host of ["https://events.example.com/ingest", "https://tracking.vercel.app"]) {
      expect(() =>
        parsePublicEnv({
          NEXT_PUBLIC_APP_URL: "https://events.example.com",
          NEXT_PUBLIC_POSTHOG_HOST: host,
        }),
      ).toThrow("outside Vercel");
    }
  });
  it("accepts direct ingestion and a distinct managed proxy", () => {
    for (const host of ["https://eu.i.posthog.com", "https://analytics.example.com"]) {
      expect(
        parsePublicEnv({
          NEXT_PUBLIC_APP_URL: "https://events.example.com",
          NEXT_PUBLIC_POSTHOG_HOST: host,
        }).NEXT_PUBLIC_POSTHOG_HOST,
      ).toBe(host);
    }
  });
});
