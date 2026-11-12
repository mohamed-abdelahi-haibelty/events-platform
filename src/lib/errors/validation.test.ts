import { describe, expect, it } from "vitest";
import { z } from "zod";

import { fieldMessages } from "./validation";

function issuesOf(schema: z.ZodType, input: unknown) {
  const result = schema.safeParse(input);
  if (result.success) throw new Error("expected the input to be invalid");
  return fieldMessages(result.error);
}

describe("fieldMessages", () => {
  it("maps each kind of Zod issue to a validation message key with its values", () => {
    const schema = z.object({
      missing: z.string(),
      empty: z.string().min(1),
      short: z.string().min(3),
      long: z.string().max(5),
      small: z.number().min(2),
      large: z.number().max(9),
      email: z.email(),
      url: z.url(),
      consent: z.literal(true, { error: "mustAccept" }),
      choice: z.enum(["a", "b"]),
    });

    expect(
      issuesOf(schema, {
        empty: "",
        short: "ab",
        long: "abcdefg",
        small: 1,
        large: 10,
        email: "nope",
        url: "nope",
        consent: false,
        choice: "c",
      }),
    ).toEqual({
      missing: { key: "required" },
      empty: { key: "required" },
      short: { key: "tooShort", values: { min: 3 } },
      long: { key: "tooLong", values: { max: 5 } },
      small: { key: "tooSmall", values: { min: 2 } },
      large: { key: "tooLarge", values: { max: 9 } },
      email: { key: "invalidEmail" },
      url: { key: "invalidUrl" },
      consent: { key: "mustAccept" },
      choice: { key: "invalid" },
    });
  });

  it("keeps the first issue of a field and names nested fields with dots", () => {
    const schema = z.object({
      name: z
        .string()
        .min(3)
        .regex(/^[a-z]+$/),
      address: z.object({ city: z.string().min(1) }),
    });

    expect(issuesOf(schema, { name: "A", address: { city: "" } })).toEqual({
      name: { key: "tooShort", values: { min: 3 } },
      "address.city": { key: "required" },
    });
  });
});
