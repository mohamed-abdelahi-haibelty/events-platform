// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";

import { getPlatform, isStandalone } from "./platform";

const UA = {
  androidChrome:
    "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36",
  samsung:
    "Mozilla/5.0 (Linux; Android 14; SM-A546B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/26.0 Chrome/122.0.0.0 Mobile Safari/537.36",
  androidFirefox: "Mozilla/5.0 (Android 14; Mobile; rv:132.0) Gecko/132.0 Firefox/132.0",
  androidWebView:
    "Mozilla/5.0 (Linux; Android 14; Pixel 7; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/130.0.0.0 Mobile Safari/537.36",
  iosSafari:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1",
  iosChrome:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/130.0.6723.90 Mobile/15E148 Safari/604.1",
  iosFirefox:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/132.0 Mobile/15E148 Safari/605.1.15",
  ipadDesktopMode:
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15",
  whatsappAndroid:
    "Mozilla/5.0 (Linux; Android 14; Pixel 7; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/130.0.0.0 Mobile Safari/537.36 WhatsApp/2.24.22.79",
  whatsappIos:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 WhatsApp/2.24.22",
  facebookIos:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/FBIOS;FBAV/490.0.0.40.104;FBBV/663212345]",
  instagramAndroid:
    "Mozilla/5.0 (Linux; Android 14; Pixel 7; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/130.0.0.0 Mobile Safari/537.36 Instagram 350.0.0.42.74 Android",
  desktopChrome:
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36",
  macSafari:
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15",
};

describe("getPlatform", () => {
  it.each([
    [UA.androidChrome, 5, "android-chromium"],
    [UA.samsung, 5, "android-chromium"],
    [UA.androidFirefox, 5, "android-other"],
    [UA.iosSafari, 5, "ios-safari"],
    [UA.ipadDesktopMode, 5, "ios-safari"],
    [UA.iosChrome, 5, "ios-other"],
    [UA.iosFirefox, 5, "ios-other"],
    [UA.whatsappAndroid, 5, "in-app"],
    [UA.whatsappIos, 5, "in-app"],
    [UA.facebookIos, 5, "in-app"],
    [UA.instagramAndroid, 5, "in-app"],
    [UA.androidWebView, 5, "in-app"],
    [UA.desktopChrome, 0, "desktop"],
    [UA.macSafari, 0, "desktop"],
  ])("classifies %s (%i touch points) as %s", (userAgent, touchPoints, platform) => {
    expect(getPlatform(userAgent, touchPoints)).toBe(platform);
  });
});

describe("isStandalone", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    Reflect.deleteProperty(navigator, "standalone");
  });

  const displayMode = (standalone: boolean) =>
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: standalone && query === "(display-mode: standalone)",
    }));

  it("is true when the installed app window reports standalone display", () => {
    displayMode(true);
    expect(isStandalone()).toBe(true);
  });

  it("is true for an iOS home-screen app, false in a browser tab", () => {
    displayMode(false);
    expect(isStandalone()).toBe(false);
    Object.defineProperty(navigator, "standalone", { value: true, configurable: true });
    expect(isStandalone()).toBe(true);
  });
});
