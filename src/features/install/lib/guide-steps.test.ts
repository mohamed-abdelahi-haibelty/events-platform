import { expect, it } from "vitest";

import { installDevice } from "./device";
import { escapeHref, guideFor, guideKindFor } from "./guide-steps";

it.each([
  ["ios-safari", "ios"],
  ["ios-other", "ios"],
  ["android-chromium", "android"],
  ["android-other", "android"],
  ["in-app", "inApp"],
  ["desktop", "desktop"],
] as const)("%s gets the %s guide", (platform, kind) => {
  expect(guideKindFor(platform)).toBe(kind);
});

it("walks an iPhone through Share, Add to Home Screen and Add to the home screen", () => {
  const guide = guideFor("ios", installDevice("Mozilla iPhone Safari/604.1", 5), "ios-safari");
  expect(guide.toolbar).toBe("bottom");
  expect(guide.steps.map((step) => step.scene)).toEqual([
    "ios-share",
    "ios-add-row",
    "ios-confirm",
    "home",
  ]);
  expect(guide.steps[0]?.caption).toBe("iosSharePhone");
});

it("puts Share at the top on an iPad and in other iOS browsers", () => {
  const ipad = guideFor("ios", installDevice("Macintosh Safari/604.1", 5), "ios-safari");
  expect(ipad.toolbar).toBe("top");
  expect(ipad.steps[0]?.caption).toBe("iosShareTablet");
  const chrome = guideFor("ios", installDevice("iPhone CriOS/120", 5), "ios-other");
  expect(chrome.toolbar).toBe("top");
  expect(chrome.steps[0]?.caption).toBe("iosShareOther");
});

it("names the in-app browser and the browser it leaves for", () => {
  const whatsapp = guideFor("inApp", installDevice("Mozilla iPhone WhatsApp/2.24", 5));
  expect(whatsapp.browser).toBe("safari");
  expect(whatsapp.steps.map((step) => step.caption)).toEqual([
    "whatsapp",
    "inAppOpen",
    "inAppReopenedSafari",
  ]);
  const instagram = guideFor("inApp", installDevice("Mozilla Android Instagram 300", 0));
  expect(instagram.browser).toBe("chrome");
  expect(instagram.steps[0]?.caption).toBe("instagram");
});

it("leaves an in-app browser for Safari or Chrome on the same guide page", () => {
  const url = "https://events.mr/fr/install?x=1";
  expect(escapeHref("safari", url)).toBe("x-safari-https://events.mr/fr/install?x=1");
  expect(escapeHref("chrome", url)).toBe(
    "intent://events.mr/fr/install?x=1#Intent;scheme=https;package=com.android.chrome;" +
      `S.browser_fallback_url=${encodeURIComponent(url)};end`,
  );
});

it("has no demo on a computer", () => {
  expect(guideFor("desktop", installDevice("Mozilla Windows", 0)).steps).toEqual([]);
});
