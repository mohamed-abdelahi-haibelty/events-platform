export type InAppBrowser = "whatsapp" | "facebook" | "instagram" | "tiktok" | "otherBrowser";

export function installDevice(
  userAgent: string = navigator.userAgent,
  touchPoints: number = navigator.maxTouchPoints,
) {
  const tablet = /iPad/i.test(userAgent) || (/Macintosh/.test(userAgent) && touchPoints > 1);
  let browser: InAppBrowser = "otherBrowser";
  if (/WhatsApp/i.test(userAgent)) browser = "whatsapp";
  else if (/FBAN|FBAV|FB_IAB|FBIOS/i.test(userAgent)) browser = "facebook";
  else if (/Instagram/i.test(userAgent)) browser = "instagram";
  else if (/TikTok|musical_ly|Bytedance|trill/i.test(userAgent)) browser = "tiktok";

  return { tablet, ios: tablet || /iPhone|iPod/i.test(userAgent), browser };
}
