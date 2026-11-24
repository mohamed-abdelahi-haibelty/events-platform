import { expect, test } from "vitest";

import { isPushProviderEndpoint } from "./endpoint";

test.each([
  "https://fcm.googleapis.com/fcm/send/example",
  "https://updates.push.services.mozilla.com/wpush/v2/example",
  "https://web.push.apple.com/QExample",
  "https://wns2-par01p.notify.windows.com/w/?token=example",
])("allows supported push service endpoint %s", (url) => {
  expect(isPushProviderEndpoint(url)).toBe(true);
});

test.each([
  "https://example.test/web-push",
  "https://fcm.googleapis.com:444/web-push",
  "https://someone@fcm.googleapis.com/web-push",
  "https://web.push.apple.com.example.test/web-push",
  "http://fcm.googleapis.com/web-push",
])("rejects unsupported push service endpoint %s", (url) => {
  expect(isPushProviderEndpoint(url)).toBe(false);
});
