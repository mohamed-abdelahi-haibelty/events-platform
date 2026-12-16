import { describe, expect, test } from "vitest";

import { phoneSearchDigits } from "./account-search";

describe("phoneSearchDigits", () => {
  test("keeps the digits of a number typed with spaces, dashes or brackets", () => {
    expect(phoneSearchDigits("36 00 00 01")).toBe("36000001");
    expect(phoneSearchDigits("36-00-00-01")).toBe("36000001");
    expect(phoneSearchDigits("(222) 36 00")).toBe("2223600");
  });

  test("drops the international prefix 00, keeps a leading +", () => {
    expect(phoneSearchDigits("00222 36 00 00 01")).toBe("22236000001");
    expect(phoneSearchDigits("+222 36 00 00 01")).toBe("22236000001");
  });

  test("ignores text and too-short numbers", () => {
    expect(phoneSearchDigits("Faisal")).toBeNull();
    expect(phoneSearchDigits("a1b2c3d4")).toBeNull();
    expect(phoneSearchDigits("123")).toBeNull();
    expect(phoneSearchDigits("   ")).toBeNull();
  });
});
