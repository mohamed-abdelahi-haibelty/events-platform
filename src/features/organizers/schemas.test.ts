import { describe, expect, test } from "vitest";
import { ADMIN } from "@/lib/config";
import { fieldMessages } from "@/lib/errors/validation";
import {
  organizerApplicationSchema,
  organizerDecisionSchema,
  organizerNameDecisionSchema,
  organizerNameRequestSchema,
  organizerProfileSchema,
} from "./schemas";

const doc = (n: number) => `dev/private_document/doc${n}`;
const valid = {
  name: "Comedy Pod",
  organizationType: "association",
  description: "Scène de stand-up à Nouakchott, soirées en arabe et en français.",
  websiteUrl: "https://comedypod.example",
  contactEmail: " Contact@ComedyPod.example ",
  contactPhone: "22 12 34 56",
  cityId: "019a0000-0000-7000-8000-000000000001",
  logoPublicId: "dev/organizer_logo/logo1",
  documents: [doc(1)],
  declaration: true,
  turnstileToken: "token",
};
const errors = (input: unknown) => {
  const result = organizerApplicationSchema.safeParse(input);
  return result.success ? {} : fieldMessages(result.error);
};

test("a complete application parses and normalises contact details", () => {
  expect(organizerApplicationSchema.parse(valid)).toMatchObject({
    contactEmail: "contact@comedypod.example",
    contactPhone: "+22222123456",
    websiteUrl: "https://comedypod.example",
  });
});

test("the website is optional but must use https", () => {
  expect(organizerApplicationSchema.parse({ ...valid, websiteUrl: "" }).websiteUrl).toBeNull();
  expect(organizerApplicationSchema.parse({ ...valid, websiteUrl: undefined }).websiteUrl).toBe(
    null,
  );
  for (const websiteUrl of ["http://comedypod.example", "javascript:alert(1)", "comedypod"])
    expect(errors({ ...valid, websiteUrl })).toEqual({ websiteUrl: { key: "invalidUrl" } });
});

test("the logo is optional", () => {
  expect(organizerApplicationSchema.parse({ ...valid, logoPublicId: "" }).logoPublicId).toBeNull();
});

test("one to three distinct supporting documents are required", () => {
  expect(errors({ ...valid, documents: [] })).toEqual({ documents: { key: "required" } });
  expect(errors({ ...valid, documents: [1, 2, 3, 4].map(doc) })).toEqual({
    documents: { key: "tooLarge", values: { max: 3 } },
  });
  expect(
    organizerApplicationSchema.parse({ ...valid, documents: [1, 2, 3].map(doc) }).documents,
  ).toHaveLength(3);
  expect(errors({ ...valid, documents: [doc(1), doc(1)] })).toEqual({
    documents: { key: "invalid" },
  });
});

test("every required field is reported, and the declaration must be accepted", () => {
  expect(
    Object.keys(
      errors({
        ...valid,
        name: " ",
        organizationType: "",
        description: "",
        contactEmail: "",
        contactPhone: "",
        cityId: "",
        declaration: false,
      }),
    ).toSorted(),
  ).toEqual([
    "cityId",
    "contactEmail",
    "contactPhone",
    "declaration",
    "description",
    "name",
    "organizationType",
  ]);
  expect(errors({ ...valid, declaration: false })).toEqual({ declaration: { key: "mustAccept" } });
  expect(errors({ ...valid, organizationType: "club" })).toHaveProperty("organizationType");
  expect(errors({ ...valid, description: "Trop court" })).toEqual({
    description: { key: "tooShort", values: { min: 30 } },
  });
});

test("settings take the public profile fields only, for one organizer", () => {
  const { documents, declaration, turnstileToken, ...profile } = valid;
  expect(documents && declaration && turnstileToken).toBeTruthy();
  const parsed = organizerProfileSchema.parse({
    ...profile,
    organizerId: "019a0000-0000-7000-8000-000000000002",
    documents: [doc(9)],
  });
  expect(parsed).not.toHaveProperty("documents");
  expect(organizerProfileSchema.safeParse(profile).success).toBe(false);
});

test("settings never carry the verified name: a new name is a request", () => {
  const { documents, declaration, turnstileToken, ...profile } = valid;
  expect(documents && declaration && turnstileToken).toBeTruthy();
  const parsed = organizerProfileSchema.parse({
    ...profile,
    organizerId: "019a0000-0000-7000-8000-000000000002",
    name: "Nouveau nom",
  });
  expect(parsed).not.toHaveProperty("name");
});

describe("organizerNameRequestSchema", () => {
  const organizerId = "019a77bc-0800-7000-8000-000000000001";

  test("a new name needs a reason, and both are trimmed", () => {
    expect(
      organizerNameRequestSchema.parse({
        organizerId,
        name: "  Comedy Pod Nouakchott ",
        reason: " Nouveau nom officiel ",
      }),
    ).toEqual({ organizerId, name: "Comedy Pod Nouakchott", reason: "Nouveau nom officiel" });
    const missing = organizerNameRequestSchema.safeParse({ organizerId, name: "Pod", reason: " " });
    expect(missing.error?.issues[0]?.path).toEqual(["reason"]);
  });

  test("refuses a blank name", () => {
    const blank = organizerNameRequestSchema.safeParse({ organizerId, name: " ", reason: "Typo" });
    expect(blank.error?.issues[0]?.path).toEqual(["name"]);
  });
});

describe("organizerNameDecisionSchema", () => {
  const requestId = "019a77bc-0800-7000-8000-000000000003";

  test("accepting needs no reason; refusing needs one", () => {
    expect(organizerNameDecisionSchema.safeParse({ requestId, decision: "approve" }).success).toBe(
      true,
    );
    const missing = organizerNameDecisionSchema.safeParse({
      requestId,
      decision: "refuse",
      reason: "  ",
    });
    expect(missing.error?.issues[0]?.path).toEqual(["reason"]);
    expect(
      organizerNameDecisionSchema.safeParse({
        requestId,
        decision: "refuse",
        reason: "Le nouveau nom ne correspond pas aux statuts.",
      }).success,
    ).toBe(true);
  });
});

describe("organizerDecisionSchema", () => {
  const organizerId = "019a77bc-0800-7000-8000-000000000001";

  test("approving needs no reason", () => {
    expect(
      organizerDecisionSchema.safeParse({ organizerId, decision: "approve", reason: "" }).success,
    ).toBe(true);
  });

  test.each(["reject", "suspend", "reinstate"] as const)(
    "%s requires a written reason",
    (decision) => {
      const missing = organizerDecisionSchema.safeParse({ organizerId, decision, reason: "   " });
      expect(missing.success).toBe(false);
      expect(missing.error?.issues[0]?.path).toEqual(["reason"]);
      const given = organizerDecisionSchema.safeParse({
        organizerId,
        decision,
        reason: "  Justificatif illisible.  ",
      });
      expect(given.success && given.data.reason).toBe("Justificatif illisible.");
    },
  );

  test("refuses an unknown decision, a bad id and an over-long reason", () => {
    expect(organizerDecisionSchema.safeParse({ organizerId, decision: "delete" }).success).toBe(
      false,
    );
    expect(
      organizerDecisionSchema.safeParse({ organizerId: "1", decision: "approve" }).success,
    ).toBe(false);
    expect(
      organizerDecisionSchema.safeParse({
        organizerId,
        decision: "reject",
        reason: "x".repeat(ADMIN.reasonMaxLength + 1),
      }).success,
    ).toBe(false);
  });
});
