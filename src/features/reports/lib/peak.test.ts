import { describe, expect, test } from "vitest";

import { peakOf } from "./peak";

const point = (key: string, value: number) => ({ key, label: key, value });

describe("peakOf", () => {
  test("is the highest point, the earliest one on a tie", () => {
    expect(peakOf([point("a", 2), point("b", 5), point("c", 5)])?.key).toBe("b");
  });

  test("is none with fewer than two points or nothing counted", () => {
    expect(peakOf([point("a", 9)])).toBeNull();
    expect(peakOf([point("a", 0), point("b", 0)])).toBeNull();
    expect(peakOf([])).toBeNull();
  });
});
