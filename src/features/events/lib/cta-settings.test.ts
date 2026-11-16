import { describe, expect, it } from "vitest";

import { ctaSettingsIssues, storedCtaSettings } from "./cta-settings";

const base = { ctaUrl: null, contactEmail: null, contactPhone: null };

describe("ctaSettingsIssues", () => {
  it("accepts the register and none modes without anything else", () => {
    expect(ctaSettingsIssues({ ...base, ctaMode: "register" })).toEqual([]);
    expect(ctaSettingsIssues({ ...base, ctaMode: "none" })).toEqual([]);
  });

  it("requires a website address for the external link mode", () => {
    expect(ctaSettingsIssues({ ...base, ctaMode: "external_link" })).toEqual(["url_required"]);
    expect(
      ctaSettingsIssues({ ...base, ctaMode: "external_link", ctaUrl: "https://example.org" }),
    ).toEqual([]);
  });

  it("refuses an address that is not https", () => {
    expect(
      ctaSettingsIssues({ ...base, ctaMode: "external_link", ctaUrl: "http://example.org" }),
    ).toEqual(["url_required"]);
  });

  it("requires an email or a phone for the contact mode", () => {
    expect(ctaSettingsIssues({ ...base, ctaMode: "contact" })).toEqual(["contact_required"]);
    expect(
      ctaSettingsIssues({ ...base, ctaMode: "contact", contactEmail: "team@example.org" }),
    ).toEqual([]);
    expect(
      ctaSettingsIssues({ ...base, ctaMode: "contact", contactPhone: "+22212345678" }),
    ).toEqual([]);
  });
});

describe("storedCtaSettings", () => {
  it("keeps only what the chosen mode uses", () => {
    const all = {
      ctaUrl: "https://example.org",
      contactEmail: "team@example.org",
      contactPhone: "+22212345678",
    };
    expect(storedCtaSettings({ ...all, ctaMode: "register" })).toEqual({
      ctaMode: "register",
      ...base,
    });
    expect(storedCtaSettings({ ...all, ctaMode: "external_link" })).toEqual({
      ctaMode: "external_link",
      ...base,
      ctaUrl: all.ctaUrl,
    });
    expect(storedCtaSettings({ ...all, ctaMode: "contact" })).toEqual({
      ctaMode: "contact",
      ...base,
      contactEmail: all.contactEmail,
      contactPhone: all.contactPhone,
    });
  });
});
