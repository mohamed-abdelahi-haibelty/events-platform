import { expect, it } from "vitest";

import { installDevice } from "./device";

it.each([
  ["iPhone WhatsApp", 1, true, false, "whatsapp"],
  ["iPad FBAV/1", 5, true, true, "facebook"],
  ["Android Instagram", 5, false, false, "instagram"],
  ["Android TikTok", 5, false, false, "tiktok"],
  ["Macintosh Safari", 5, true, true, "otherBrowser"],
  ["Macintosh Safari", 0, false, false, "otherBrowser"],
])("gets the guide details for %s with %i touch points", (ua, touches, ios, tablet, browser) => {
  expect(installDevice(ua, touches)).toEqual({ ios, tablet, browser });
});
