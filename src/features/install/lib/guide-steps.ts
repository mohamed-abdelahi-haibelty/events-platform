import type { Platform } from "@/lib/pwa/platform";

import type { InAppBrowser } from "./device";

/** A screen of the animated phone demo; the finger taps one control on it. */
export type DemoScene =
  | "ios-share"
  | "ios-add-row"
  | "ios-confirm"
  | "android-menu"
  | "android-install-row"
  | "android-confirm"
  | "in-app-menu"
  | "in-app-open-row"
  | "in-app-reopened"
  | "home";

/** Caption keys of the guide labels, one per step. */
export type StepCaption =
  | "iosSharePhone"
  | "iosShareTablet"
  | "iosShareOther"
  | "iosAdd"
  | "iosConfirm"
  | "androidMenu"
  | "androidInstall"
  | "androidConfirm"
  | InAppBrowser
  | "inAppOpen"
  | "inAppReopenedSafari"
  | "inAppReopenedChrome"
  | "done";

export type GuideStep = { scene: DemoScene; caption: StepCaption };

export type GuideKind = "ios" | "android" | "inApp" | "desktop";

export type Guide = {
  kind: GuideKind;
  /** Where the browser's own toolbar sits on this device. */
  toolbar: "top" | "bottom";
  /** The browser an in-app visitor is sent to. */
  browser: "safari" | "chrome";
  steps: GuideStep[];
};

export type GuideDevice = { tablet: boolean; ios: boolean; browser: InAppBrowser };

const done: GuideStep = { scene: "home", caption: "done" };

/** The demo for one device: what the visitor taps, in order, until the icon appears. */
export function guideFor(kind: GuideKind, device: GuideDevice, platform?: Platform): Guide {
  const browser = device.ios ? "safari" : "chrome";
  if (kind === "ios") {
    const other = platform === "ios-other";
    const top = device.tablet || other;
    return {
      kind,
      toolbar: top ? "top" : "bottom",
      browser,
      steps: [
        {
          scene: "ios-share",
          caption: other ? "iosShareOther" : device.tablet ? "iosShareTablet" : "iosSharePhone",
        },
        { scene: "ios-add-row", caption: "iosAdd" },
        { scene: "ios-confirm", caption: "iosConfirm" },
        done,
      ],
    };
  }
  if (kind === "android") {
    return {
      kind,
      toolbar: "top",
      browser,
      steps: [
        { scene: "android-menu", caption: "androidMenu" },
        { scene: "android-install-row", caption: "androidInstall" },
        { scene: "android-confirm", caption: "androidConfirm" },
        done,
      ],
    };
  }
  if (kind === "inApp") {
    return {
      kind,
      toolbar: "top",
      browser,
      steps: [
        { scene: "in-app-menu", caption: device.browser },
        { scene: "in-app-open-row", caption: "inAppOpen" },
        {
          scene: "in-app-reopened",
          caption: browser === "safari" ? "inAppReopenedSafari" : "inAppReopenedChrome",
        },
      ],
    };
  }
  return { kind, toolbar: "top", browser, steps: [] };
}

/** The guide a platform gets by default. */
export function guideKindFor(platform: Platform): GuideKind {
  if (platform === "ios-safari" || platform === "ios-other") return "ios";
  if (platform === "android-chromium" || platform === "android-other") return "android";
  if (platform === "in-app") return "inApp";
  return "desktop";
}

/**
 * A link that leaves an in-app browser for the real one, on the install guide: Android
 * opens Chrome through an intent (falling back to the same page when Chrome is missing);
 * iOS 17 and later open Safari through its own scheme. Apps that block the switch leave
 * the visitor on the page, where the demo shows the manual way.
 */
export function escapeHref(browser: "safari" | "chrome", url: string): string {
  const target = new URL(url);
  const rest = `${target.host}${target.pathname}${target.search}`;
  if (browser === "safari") return `x-safari-https://${rest}`;
  return `intent://${rest}#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(target.href)};end`;
}
