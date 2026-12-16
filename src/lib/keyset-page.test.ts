import { expect, test } from "vitest";

import { keysetPage } from "./keyset-cursor";

test("the first page has nothing before it, and more after it when one extra row was read", () => {
  expect(keysetPage([1, 2, 3], 2, { cursor: null, back: false })).toEqual({
    rows: [1, 2],
    hasPrevious: false,
    hasNext: true,
  });
  expect(keysetPage([1, 2], 2, { cursor: null, back: false }).hasNext).toBe(false);
});

test("going forward, the page that was left is before", () => {
  expect(keysetPage([3], 2, { cursor: {}, back: false })).toEqual({
    rows: [3],
    hasPrevious: true,
    hasNext: false,
  });
});

test("going back, rows read in reverse are turned round and the page that was left is next", () => {
  expect(keysetPage([4, 3, 2], 2, { cursor: {}, back: true })).toEqual({
    rows: [3, 4],
    hasPrevious: true,
    hasNext: true,
  });
  expect(keysetPage([2, 1], 2, { cursor: {}, back: true }).hasPrevious).toBe(false);
});

test("going back without a cursor is the first page", () => {
  expect(keysetPage([1, 2], 2, { cursor: null, back: true })).toEqual({
    rows: [1, 2],
    hasPrevious: false,
    hasNext: false,
  });
});
