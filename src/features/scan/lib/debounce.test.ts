import { expect, test } from "vitest";
import { createScanDebounce } from "./debounce";

test("accepts each card once until it leaves the frame, ignoring intermittent missed reads", () => {
  const scan = createScanDebounce();
  expect(scan("card")).toBe(true);
  expect(scan("card")).toBe(false);
  for (let frame = 0; frame < 3; frame++) expect(scan(null)).toBe(false);
  expect(scan("card")).toBe(false);
  for (let frame = 0; frame < 4; frame++) expect(scan(null)).toBe(false);
  expect(scan("card")).toBe(true);
  expect(scan("another")).toBe(true);
});
