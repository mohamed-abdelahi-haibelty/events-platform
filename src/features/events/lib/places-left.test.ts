import { expect, test } from "vitest";

import { placesLeftHint } from "./places-left";

test.each([
  [120, 109, 11],
  [120, 119, 1],
  [100, 91, 9],
  [20, 19, 1],
])("capacity %i with %i registered: %i places left are shown", (capacity, registered, left) => {
  expect(placesLeftHint(capacity, registered)).toBe(left);
});

test.each([
  [null, 50],
  [120, 108],
  [100, 90],
  [100, 100],
  [100, 120],
  [10, 0],
  [5, 4],
])("capacity %s with %i registered: no hint", (capacity, registered) => {
  expect(placesLeftHint(capacity, registered)).toBeNull();
});
