import { expect, test } from "vitest";
import { submissionKind } from "./submission";

test("a user without an organizer creates a new pending application", () => {
  expect(submissionKind(null)).toEqual({ ok: true, value: "create" });
});

test("only a rejected application can be edited and resubmitted", () => {
  expect(submissionKind("rejected")).toEqual({ ok: true, value: "resubmit" });
  for (const status of ["pending", "approved", "suspended"] as const)
    expect(submissionKind(status)).toEqual({ ok: false, code: "ORGANIZER_EXISTS" });
});
