import { PUSH } from "../config";

/**
 * When to show our notification sheet (pure). The browser's own prompt is only ever
 * requested from the sheet's "Activer" button; nothing here runs on page load.
 */
export type PushSupport = "supported" | "ios-install" | "unsupported";

/** What the page started from: a plain visit never offers anything. */
export type PromptTrigger = "visit" | "registration" | "milestone" | "request";

export type PromptState = {
  permission: NotificationPermission;
  /** This device has an active subscription saved for the account. */
  subscribed: boolean;
  dismissCount: number;
  dismissedAt: Date | null;
};

export type PromptView = "none" | "sheet" | "ios" | "blocked";

const DAY_MS = 24 * 60 * 60 * 1000;

export function promptFor(
  trigger: PromptTrigger,
  support: PushSupport,
  state: PromptState,
  now: Date,
): PromptView {
  if (trigger === "visit" || support === "unsupported") return "none";
  if (state.permission === "granted" && state.subscribed) return "none";
  // The automatic offer, iPhone steps included: every 30 days at most, three times in all.
  if (trigger !== "request") {
    if (state.dismissCount >= PUSH.promptMaxDismissals) return "none";
    if (
      state.dismissedAt &&
      now.getTime() - state.dismissedAt.getTime() < PUSH.promptSpacingDays * DAY_MS
    )
      return "none";
  }
  if (state.permission === "denied") return trigger === "request" ? "blocked" : "none";
  if (support === "ios-install") return "ios";
  return "sheet";
}

/**
 * Feature detection, not the user agent: Safari on iOS in a tab has `navigator.standalone`
 * (false) and no `PushManager`; added to the home screen, it has both.
 */
export function detectPushSupport(features: {
  hasServiceWorker: boolean;
  hasPushManager: boolean;
  hasNotification: boolean;
  appleStandalone: boolean | undefined;
}): PushSupport {
  if (features.hasServiceWorker && features.hasPushManager && features.hasNotification)
    return "supported";
  if (features.appleStandalone === false && !features.hasPushManager) return "ios-install";
  return "unsupported";
}
