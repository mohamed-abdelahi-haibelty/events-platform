import { describe, expect, it } from "vitest";

import type { Platform } from "@/lib/pwa/platform";
import { shouldOffer, type PromptState } from "./prompt-state";

const day = 86_400_000;
const now = 100 * day;
const base: PromptState = {
  platform: "android-chromium",
  isStandalone: false,
  trigger: "registration",
  lastDismissedAt: null,
  installedAt: null,
  visits: 2,
};

describe("shouldOffer", () => {
  const platforms = [
    ["android-chromium", "native_prompt"],
    ["android-other", "open_in_browser_guide"],
    ["ios-safari", "ios_guide"],
    ["ios-other", "open_in_browser_guide"],
    ["in-app", "open_in_browser_guide"],
    ["desktop", "desktop_hint"],
  ] as const satisfies ReadonlyArray<readonly [Platform, string]>;

  for (const [platform, offer] of platforms) {
    it.each(["registration", "calendar", "scanner", null] as const)(
      `checks ${platform} for %s across standalone and dismissal states`,
      (trigger) => {
        for (const isStandalone of [false, true]) {
          for (const lastDismissedAt of [null, now - 30 * day + 1, now - 30 * day]) {
            const quiet = lastDismissedAt === now - 30 * day + 1;
            expect(
              shouldOffer({ ...base, platform, isStandalone, trigger, lastDismissedAt }, now),
            ).toBe(isStandalone || !trigger || quiet ? "none" : offer);
          }
        }
      },
    );
  }

  it("requires two sessions for the calendar and offers at most once per session", () => {
    expect(shouldOffer({ ...base, trigger: "calendar", visits: 1 }, now)).toBe("none");
    expect(shouldOffer({ ...base, offeredThisSession: true }, now)).toBe("none");
  });

  it.each(["form", "scan", "payment"] as const)("stays quiet during %s", (context) => {
    expect(shouldOffer({ ...base, context }, now)).toBe("none");
  });

  it("stops offering after installation", () => {
    expect(shouldOffer({ ...base, installedAt: now }, now)).toBe("none");
  });
});
