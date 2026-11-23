/**
 * Which install path a device has, for the install guide: Chromium on Android shows
 * a native prompt; Safari on iOS adds to the home screen by hand; other iOS browsers
 * and Android browsers have their own menus; in-app browsers (WhatsApp, Facebook,
 * Instagram…) cannot install at all, so the visitor must open the page in a browser.
 */
export type Platform =
  "android-chromium" | "android-other" | "ios-safari" | "ios-other" | "in-app" | "desktop";

const IN_APP =
  /FBAN|FBAV|FB_IAB|FBIOS|Instagram|WhatsApp|Line\/|Snapchat|TikTok|musical_ly|Bytedance|trill|; wv\)/i;
const IOS_OTHER = /CriOS|FxiOS|EdgiOS|OPiOS|GSA\//;

export function getPlatform(
  userAgent: string = navigator.userAgent,
  maxTouchPoints: number = navigator.maxTouchPoints,
): Platform {
  if (IN_APP.test(userAgent)) return "in-app";
  // iPadOS Safari presents itself as a Mac; only touch support tells them apart.
  const isIos =
    /iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1);
  if (isIos) {
    if (IOS_OTHER.test(userAgent)) return "ios-other";
    return /Safari\//.test(userAgent) ? "ios-safari" : "in-app";
  }
  if (/Android/.test(userAgent))
    return /Chrome\//.test(userAgent) ? "android-chromium" : "android-other";
  return "desktop";
}

/** Whether the app runs installed (home screen / app window) rather than in a tab. */
export function isStandalone(): boolean {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}
