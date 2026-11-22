import { describe, expect, test } from "vitest";

import { SPONSOR_INQUIRIES } from "@/lib/config";

import { inquiryStatusSchema, sponsorInquiryFormSchema } from "./schemas";

const valid = {
  eventId: "0195f9a2-7a3c-7cc1-8f00-000000000001",
  name: "Aminata Diallo",
  company: "Nour Télécom",
  email: " Aminata@Nour.example ",
  phone: "",
  message: "Nous aimerions sponsoriser la soirée (stand + visibilité).",
  website: "",
  turnstileToken: "token",
};

function issues(input: Record<string, unknown>) {
  const result = sponsorInquiryFormSchema.safeParse({ ...valid, ...input });
  return result.success ? {} : Object.fromEntries(result.error.issues.map((i) => [i.path[0], i]));
}

describe("sponsorInquiryFormSchema", () => {
  test("accepts a complete inquiry, normalises email and leaves phone empty", () => {
    const parsed = sponsorInquiryFormSchema.parse(valid);
    expect(parsed.email).toBe("aminata@nour.example");
    expect(parsed.phone).toBeNull();
  });

  test("requires name, company, email and message", () => {
    const found = issues({ name: " ", company: "", email: "", message: "" });
    expect(Object.keys(found).sort()).toEqual(["company", "email", "message", "name"]);
  });

  test("message is 20 to 2,000 characters, counted after sanitising", () => {
    const min = SPONSOR_INQUIRIES.messageMinLength;
    const max = SPONSOR_INQUIRIES.messageMaxLength;
    expect(issues({ message: "x".repeat(min) })).toEqual({});
    expect(issues({ message: "x".repeat(max) })).toEqual({});
    expect(Object.keys(issues({ message: "x".repeat(min - 1) }))).toEqual(["message"]);
    expect(Object.keys(issues({ message: "x".repeat(max + 1) }))).toEqual(["message"]);
    // Tags do not count towards the minimum.
    expect(Object.keys(issues({ message: `<b>${"x".repeat(min - 1)}</b>` }))).toEqual(["message"]);
  });

  test("stores the message as plain text", () => {
    const parsed = sponsorInquiryFormSchema.parse({
      ...valid,
      message: "<p>Bonjour</p>\r\nNous voulons un <b>stand</b> à l'entrée.",
    });
    expect(parsed.message).toBe("Bonjour\nNous voulons un stand à l'entrée.");
  });

  test("limits name, company and email length", () => {
    expect(Object.keys(issues({ name: "n".repeat(SPONSOR_INQUIRIES.nameMaxLength + 1) }))).toEqual([
      "name",
    ]);
    expect(
      Object.keys(issues({ company: "c".repeat(SPONSOR_INQUIRIES.companyMaxLength + 1) })),
    ).toEqual(["company"]);
    expect(Object.keys(issues({ email: `${"e".repeat(250)}@x.example` }))).toEqual(["email"]);
    expect(Object.keys(issues({ email: "not-an-email" }))).toEqual(["email"]);
  });

  test("keeps the honeypot value so the action can see it was filled", () => {
    expect(sponsorInquiryFormSchema.parse({ ...valid, website: "spam.example" }).website).toBe(
      "spam.example",
    );
    expect(sponsorInquiryFormSchema.parse({ ...valid, website: undefined }).website).toBe("");
  });
});

describe("inquiryStatusSchema", () => {
  test("accepts the four statuses only", () => {
    for (const status of ["new", "read", "replied", "archived"])
      expect(inquiryStatusSchema.parse(status)).toBe(status);
    expect(inquiryStatusSchema.safeParse("deleted").success).toBe(false);
  });
});
