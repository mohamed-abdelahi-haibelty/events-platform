import { describe, expect, test } from "vitest";

import { suggestEmail } from "./email-suggestion";

describe("suggestEmail", () => {
  test("corrects a one- or two-letter slip in a common provider", () => {
    expect(suggestEmail("awa@gmial.com")).toBe("awa@gmail.com");
    expect(suggestEmail("awa@gmail.con")).toBe("awa@gmail.com");
    expect(suggestEmail("awa@hotmial.fr")).toBe("awa@hotmail.fr");
    expect(suggestEmail("awa@yaho.fr")).toBe("awa@yahoo.fr");
    expect(suggestEmail("awa@outlok.com")).toBe("awa@outlook.com");
  });

  test("ignores case and surrounding spaces, and keeps the local part as typed", () => {
    expect(suggestEmail("  Awa.Sall@GMAIL.CMO ")).toBe("Awa.Sall@gmail.com");
  });

  test("says nothing for a correct provider or an unrelated domain", () => {
    expect(suggestEmail("awa@gmail.com")).toBeNull();
    expect(suggestEmail("awa@hec.mr")).toBeNull();
    expect(suggestEmail("awa@example.test")).toBeNull();
    expect(suggestEmail("awa@mauritel.mr")).toBeNull();
  });

  test("says nothing until there is a local part and a domain", () => {
    expect(suggestEmail("")).toBeNull();
    expect(suggestEmail("awa")).toBeNull();
    expect(suggestEmail("@gmial.com")).toBeNull();
    expect(suggestEmail("awa@")).toBeNull();
    expect(suggestEmail("awa@gm")).toBeNull();
  });
});
