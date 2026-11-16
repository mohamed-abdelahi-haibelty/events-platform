import { describe, expect, it } from "vitest";

import { REGISTRATION_QUESTIONS as Q } from "@/lib/config";

import { buildAnswerSchema } from "./answer-schema";
import type { CustomQuestion, EventQuestion } from "./questions";

const ID = {
  short: "0190a000-0000-7000-8000-000000000001",
  long: "0190a000-0000-7000-8000-000000000002",
  single: "0190a000-0000-7000-8000-000000000003",
  multi: "0190a000-0000-7000-8000-000000000004",
  archived: "0190a000-0000-7000-8000-000000000005",
  profile: "0190a000-0000-7000-8000-000000000006",
};
const options = ["a", "b", "c"].map((id) => ({ id, label: { fr: id.toUpperCase() } }));

function question(id: string, kind: CustomQuestion["kind"], extra: Partial<CustomQuestion> = {}) {
  return {
    id,
    kind,
    label: { fr: kind },
    helpText: {},
    options: kind === "single_choice" || kind === "multiple_choice" ? options : [],
    isRequired: true,
    archived: false,
    ...extra,
  } satisfies CustomQuestion;
}

const all: EventQuestion[] = [
  { id: ID.profile, kind: "profile", profileField: "phone" },
  question(ID.short, "short_text"),
  question(ID.long, "long_text"),
  question(ID.single, "single_choice"),
  question(ID.multi, "multiple_choice"),
  question(ID.archived, "short_text", { archived: true }),
];
const valid = {
  [ID.short]: "Licence",
  [ID.long]: "Long text",
  [ID.single]: "b",
  [ID.multi]: ["a", "c"],
};

describe("buildAnswerSchema", () => {
  it("accepts a complete answer for each kind", () => {
    const parsed = buildAnswerSchema(all).safeParse(valid);
    expect(parsed.success).toBe(true);
    expect(parsed.data).toEqual(valid);
  });

  it("requires every required question", () => {
    for (const id of [ID.short, ID.long, ID.single, ID.multi]) {
      const parsed = buildAnswerSchema(all).safeParse({ ...valid, [id]: undefined });
      expect(parsed.success, id).toBe(false);
      expect(parsed.error?.issues[0]?.path).toEqual([id]);
    }
    expect(buildAnswerSchema(all).safeParse({ ...valid, [ID.short]: "   " }).success).toBe(false);
    expect(buildAnswerSchema(all).safeParse({ ...valid, [ID.multi]: [] }).success).toBe(false);
  });

  it("lets optional questions be left empty and drops their empty answers", () => {
    const optional = all.map((entry) =>
      entry.kind === "profile" ? entry : { ...entry, isRequired: false },
    );
    const parsed = buildAnswerSchema(optional).safeParse({
      [ID.short]: "",
      [ID.single]: "",
      [ID.multi]: [],
    });
    expect(parsed.success).toBe(true);
    expect(parsed.data).toEqual({});
  });

  it("accepts only the question's own options", () => {
    expect(buildAnswerSchema(all).safeParse({ ...valid, [ID.single]: "z" }).success).toBe(false);
    expect(buildAnswerSchema(all).safeParse({ ...valid, [ID.multi]: ["a", "z"] }).success).toBe(
      false,
    );
  });

  it("bounds multiple choice: no repeated option, at most every option", () => {
    expect(buildAnswerSchema(all).safeParse({ ...valid, [ID.multi]: ["a", "a"] }).success).toBe(
      false,
    );
    expect(
      buildAnswerSchema(all).safeParse({ ...valid, [ID.multi]: ["a", "b", "c"] }).success,
    ).toBe(true);
  });

  it("reads a form's comma-joined multiple choice", () => {
    const parsed = buildAnswerSchema(all).safeParse({ ...valid, [ID.multi]: "a,c" });
    expect(parsed.data?.[ID.multi]).toEqual(["a", "c"]);
  });

  it("limits text length", () => {
    const short = "x".repeat(Q.shortAnswerMaxLength + 1);
    const long = "x".repeat(Q.longAnswerMaxLength + 1);
    expect(buildAnswerSchema(all).safeParse({ ...valid, [ID.short]: short }).success).toBe(false);
    expect(buildAnswerSchema(all).safeParse({ ...valid, [ID.long]: long }).success).toBe(false);
    expect(
      buildAnswerSchema(all).safeParse({ ...valid, [ID.long]: "x".repeat(Q.longAnswerMaxLength) })
        .success,
    ).toBe(true);
  });

  it("rejects unknown question ids, archived questions and profile fields", () => {
    for (const id of ["0190a000-0000-7000-8000-00000000ffff", ID.archived, ID.profile]) {
      expect(buildAnswerSchema(all).safeParse({ ...valid, [id]: "x" }).success, id).toBe(false);
    }
  });

  it("trims text answers", () => {
    const parsed = buildAnswerSchema(all).safeParse({ ...valid, [ID.short]: "  L3  " });
    expect(parsed.data?.[ID.short]).toBe("L3");
  });
});
