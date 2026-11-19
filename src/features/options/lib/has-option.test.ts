import { describe, expect, test } from "vitest";

import { hasOption } from "./has-option";

describe("hasOption", () => {
  test("reads each option's own flag", () => {
    const qrOnly = { qrEnabled: true, customCardEnabled: false };
    expect(hasOption(qrOnly, "qr_scan")).toBe(true);
    expect(hasOption(qrOnly, "custom_card")).toBe(false);
    const cardOnly = { qrEnabled: false, customCardEnabled: true };
    expect(hasOption(cardOnly, "qr_scan")).toBe(false);
    expect(hasOption(cardOnly, "custom_card")).toBe(true);
  });

  test("the free plan has neither", () => {
    const free = { qrEnabled: false, customCardEnabled: false };
    expect(hasOption(free, "qr_scan")).toBe(false);
    expect(hasOption(free, "custom_card")).toBe(false);
  });
});
