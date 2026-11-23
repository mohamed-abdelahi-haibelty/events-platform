import type { Platform } from "@/lib/pwa/platform";

import type { InstallTrigger, InstallVariant } from "@/lib/pwa/install-events";

export type PromptState = {
  platform: Platform;
  isStandalone: boolean;
  trigger: InstallTrigger | null;
  lastDismissedAt: number | null;
  installedAt: number | null;
  visits: number;
  offeredThisSession?: boolean;
  context?: "form" | "scan" | "payment";
};

const QUIET_PERIOD = 30 * 24 * 60 * 60 * 1000;

const VARIANTS: Record<Platform, InstallVariant> = {
  "android-chromium": "native_prompt",
  "android-other": "open_in_browser_guide",
  "ios-safari": "ios_guide",
  "ios-other": "open_in_browser_guide",
  "in-app": "open_in_browser_guide",
  desktop: "desktop_hint",
};

export function shouldOffer(state: PromptState, now: number): InstallVariant | "none" {
  const {
    context,
    installedAt,
    isStandalone,
    lastDismissedAt,
    offeredThisSession,
    trigger,
    visits,
  } = state;
  if (!trigger || isStandalone || installedAt !== null || context || offeredThisSession)
    return "none";
  if (lastDismissedAt !== null && now - lastDismissedAt < QUIET_PERIOD) return "none";
  if (trigger === "calendar" && visits < 2) return "none";
  return VARIANTS[state.platform];
}
