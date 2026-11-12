import { describe, expect, it } from "vitest";

import { fail, ok } from "./result";

describe("result helpers", () => {
  it("wraps a value and an expected failure in the shared shape", () => {
    expect(ok(3)).toEqual({ ok: true, value: 3 });
    expect(fail("EVENT_FULL")).toEqual({ ok: false, code: "EVENT_FULL" });
  });
});
