import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { recordInstallEvent } from "./analytics";

const capture = vi.hoisted(() => vi.fn());
vi.mock("@/lib/analytics/track", () => ({ trackInstall: capture }));

beforeEach(() => {
  capture.mockClear();
  vi.stubGlobal("navigator", { doNotTrack: null });
  vi.stubEnv("NEXT_PUBLIC_APP_ENV", "preview");
  vi.stubEnv("NEXT_PUBLIC_POSTHOG_KEY", "phc_test");
  vi.stubEnv("NEXT_PUBLIC_POSTHOG_HOST", "https://telemetry.example.test");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it("passes the bounded event to the enabled deferred transport", async () => {
  recordInstallEvent("install_offer_shown", { variant: "ios_guide", trigger: "registration" });
  await vi.dynamicImportSettled();
  expect(capture).toHaveBeenCalledExactlyOnceWith("install_offer_shown", {
    variant: "ios_guide",
    trigger: "registration",
  });
});

it.each(["NEXT_PUBLIC_APP_ENV", "NEXT_PUBLIC_POSTHOG_KEY", "NEXT_PUBLIC_POSTHOG_HOST"] as const)(
  "keeps the transport idle without %s",
  async (key) => {
    vi.stubEnv(key, undefined);
    recordInstallEvent("app_installed", {});
    await vi.dynamicImportSettled();
    expect(capture).not.toHaveBeenCalled();
  },
);

it("respects Do Not Track", async () => {
  vi.stubGlobal("navigator", { doNotTrack: "1" });
  recordInstallEvent("app_installed", {});
  await vi.dynamicImportSettled();
  expect(capture).not.toHaveBeenCalled();
});
