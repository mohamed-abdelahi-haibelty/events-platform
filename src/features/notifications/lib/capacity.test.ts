import { expect, test } from "vitest";

import { crossedCapacityThresholds } from "./capacity";

test("80% and full each fire once even after cancellations and renewed registrations", () => {
  expect(crossedCapacityThresholds(10, 6, 7, [])).toEqual([]);
  expect(crossedCapacityThresholds(10, 7, 8, [])).toEqual([80]);
  expect(crossedCapacityThresholds(10, 7, 8, [80])).toEqual([]);
  expect(crossedCapacityThresholds(10, 9, 10, [80])).toEqual([100]);
  expect(crossedCapacityThresholds(10, 9, 10, [100])).toEqual([]);
  expect(crossedCapacityThresholds(20, 15, 16, [80, 100])).toEqual([]);
  expect(crossedCapacityThresholds(20, 15, 16, [100])).toEqual([80]);
});

test("a single place can cross both thresholds, and unlimited events have none", () => {
  expect(crossedCapacityThresholds(1, 0, 1, [])).toEqual([80, 100]);
  expect(crossedCapacityThresholds(null, 0, 1, [])).toEqual([]);
});
