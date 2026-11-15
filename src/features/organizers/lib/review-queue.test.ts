import { expect, test } from "vitest";

import { ADMIN } from "@/lib/config";
import { encodeKeysetCursor } from "@/lib/keyset-cursor";

import { parseReviewQueueParams, reviewQueueQuery } from "./review-queue";

const cursor = { at: "2026-11-15T10:00:00.123456Z", id: "019a77bc-0800-7000-8000-000000000001" };

test("defaults to pending applications, oldest first, first page", () => {
  expect(parseReviewQueueParams({})).toEqual({
    status: "pending",
    q: "",
    sort: "oldest",
    cursor: null,
  });
  expect(parseReviewQueueParams(undefined)).toEqual(parseReviewQueueParams({}));
});

test("reads a status, a trimmed bounded search, the sort and a cursor; ignores junk", () => {
  expect(
    parseReviewQueueParams({
      status: "rejected",
      q: `  ${"a".repeat(ADMIN.searchMaxLength + 10)} `,
      sort: "newest",
      cursor: encodeKeysetCursor(cursor),
    }),
  ).toEqual({ status: "rejected", q: "a".repeat(ADMIN.searchMaxLength), sort: "newest", cursor });
  expect(
    parseReviewQueueParams({ status: ["approved", "x"], sort: "random", cursor: "%%" }),
  ).toEqual({
    status: "approved",
    q: "",
    sort: "oldest",
    cursor: null,
  });
  expect(parseReviewQueueParams({ status: "deleted" }).status).toBe("pending");
});

test("links keep only non-default values, and a new filter starts from the first page", () => {
  const current = parseReviewQueueParams({
    status: "approved",
    q: "pod",
    cursor: encodeKeysetCursor(cursor),
  });
  expect(reviewQueueQuery(current, { status: "pending" })).toEqual({ q: "pod" });
  expect(reviewQueueQuery(current, { sort: "newest" })).toEqual({
    status: "approved",
    q: "pod",
    sort: "newest",
  });
  expect(reviewQueueQuery(current, { cursor })).toEqual({
    status: "approved",
    q: "pod",
    cursor: encodeKeysetCursor(cursor),
  });
});
