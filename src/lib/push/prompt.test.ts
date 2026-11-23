import { describe, expect, test } from "vitest";

import { detectPushSupport, promptFor, type PromptState } from "./prompt";

const now = new Date("2026-11-20T10:00:00Z");
const daysAgo = (days: number) => new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
const fresh: PromptState = {
  permission: "default",
  subscribed: false,
  dismissCount: 0,
  dismissedAt: null,
};

describe("when the notification sheet is offered", () => {
  test("never on a visit, whatever the state", () => {
    expect(promptFor("visit", "supported", fresh, now)).toBe("none");
  });

  test("after a registration, on a device that supports push", () => {
    expect(promptFor("registration", "supported", fresh, now)).toBe("sheet");
  });

  test("after 'Not now', not again before 30 days", () => {
    const dismissed = { ...fresh, dismissCount: 1, dismissedAt: daysAgo(29) };
    expect(promptFor("registration", "supported", dismissed, now)).toBe("none");
    expect(
      promptFor("registration", "supported", { ...dismissed, dismissedAt: daysAgo(30) }, now),
    ).toBe("sheet");
  });

  test("role milestones use the shared spacing and respect denial", () => {
    expect(promptFor("milestone", "supported", fresh, now)).toBe("sheet");
    expect(promptFor("milestone", "supported", { ...fresh, dismissedAt: daysAgo(29) }, now)).toBe(
      "none",
    );
    expect(promptFor("milestone", "ios-install", { ...fresh, permission: "denied" }, now)).toBe(
      "none",
    );
  });

  test("offered three times at most", () => {
    const thrice = { ...fresh, dismissCount: 3, dismissedAt: daysAgo(90) };
    expect(promptFor("registration", "supported", thrice, now)).toBe("none");
    // The person can still turn them on from the settings or the bell.
    expect(promptFor("request", "supported", thrice, now)).toBe("sheet");
  });

  test("never after the browser blocked them; a request shows how to re-allow", () => {
    const denied = { ...fresh, permission: "denied" as const };
    expect(promptFor("registration", "supported", denied, now)).toBe("none");
    expect(promptFor("request", "supported", denied, now)).toBe("blocked");
  });

  test("not when this device already receives them", () => {
    const on = { ...fresh, permission: "granted" as const, subscribed: true };
    expect(promptFor("registration", "supported", on, now)).toBe("none");
    expect(promptFor("request", "supported", on, now)).toBe("none");
  });

  test("the iPhone steps follow the same spacing after a registration", () => {
    const dismissed = { ...fresh, dismissCount: 1, dismissedAt: daysAgo(2) };
    expect(promptFor("registration", "ios-install", dismissed, now)).toBe("none");
    expect(promptFor("request", "ios-install", dismissed, now)).toBe("ios");
  });

  test("an iPhone not installed as an app is shown how to install first", () => {
    expect(promptFor("registration", "ios-install", fresh, now)).toBe("ios");
    expect(promptFor("request", "ios-install", fresh, now)).toBe("ios");
  });

  test("nothing on a browser without web push", () => {
    expect(promptFor("registration", "unsupported", fresh, now)).toBe("none");
    expect(promptFor("request", "unsupported", fresh, now)).toBe("none");
  });
});

describe("push support, by feature detection", () => {
  const full = {
    hasServiceWorker: true,
    hasPushManager: true,
    hasNotification: true,
    appleStandalone: undefined,
  };

  test("supported with a service worker, PushManager and Notification", () => {
    expect(detectPushSupport(full)).toBe("supported");
  });

  test("Safari on iOS in a tab exposes `navigator.standalone` but no PushManager", () => {
    expect(
      detectPushSupport({
        ...full,
        hasPushManager: false,
        hasNotification: false,
        appleStandalone: false,
      }),
    ).toBe("ios-install");
  });

  test("the installed iOS app has PushManager and is supported", () => {
    expect(detectPushSupport({ ...full, appleStandalone: true })).toBe("supported");
  });

  test("anything else without PushManager is unsupported", () => {
    expect(detectPushSupport({ ...full, hasPushManager: false })).toBe("unsupported");
    expect(detectPushSupport({ ...full, hasServiceWorker: false })).toBe("unsupported");
  });
});
