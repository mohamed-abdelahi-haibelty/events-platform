import { expect, it } from "vitest";
import { readLighthouseTtfb } from "./lighthouse-metrics";

it("reads the timing row while retaining Lighthouse's following diagnostic rows", () => {
  expect(
    readLighthouseTtfb({
      details: {
        type: "table",
        items: [{ firstContentfulPaint: 1204, timeToFirstByte: 517 }, { lcpInvalidated: false }],
      },
    }),
  ).toBe(517);
});
it("rejects missing or invalid first-row timing instead of passing the budget", () => {
  for (const items of [
    [],
    [{ lcpInvalidated: false }],
    [{ timeToFirstByte: -1 }],
    [{ timeToFirstByte: "517" }],
  ])
    expect(() => readLighthouseTtfb({ details: { items } })).toThrow();
});
