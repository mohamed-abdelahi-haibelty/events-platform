import { describe, expect, it } from "vitest";

import { lcpCoverIndex } from "./lcp-cover";

describe("lcpCoverIndex", () => {
  it("picks the first event that has a cover", () => {
    expect(
      lcpCoverIndex([{ coverPublicId: null }, { coverPublicId: "a" }, { coverPublicId: "b" }]),
    ).toBe(1);
    expect(lcpCoverIndex([{ coverPublicId: "a" }, { coverPublicId: "b" }])).toBe(0);
  });

  it("returns -1 when no event has a cover, so no image is prioritized", () => {
    expect(lcpCoverIndex([{ coverPublicId: null }, { coverPublicId: null }])).toBe(-1);
    expect(lcpCoverIndex([])).toBe(-1);
  });
});
