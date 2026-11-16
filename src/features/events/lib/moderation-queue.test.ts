import { expect, test } from "vitest";

import { encodeKeysetCursor } from "@/lib/keyset-cursor";

import { moderationQueueQuery, parseModerationQueueParams } from "./moderation-queue";

const cursor = { at: "2026-11-16T10:00:00.123456Z", id: "0196f1e4-7a7b-7c3d-8e9f-a0b1c2d3e4f5" };

test("defaults to the review tab, no search and the first page", () => {
  expect(parseModerationQueueParams({})).toEqual({ tab: "review", q: "", cursor: null });
  expect(parseModerationQueueParams({ tab: "drafts", cursor: "garbage" })).toEqual({
    tab: "review",
    q: "",
    cursor: null,
  });
});

test("reads a tab, a trimmed search and a cursor", () => {
  expect(
    parseModerationQueueParams({
      tab: ["published"],
      q: "  English Night ",
      cursor: encodeKeysetCursor(cursor),
    }),
  ).toEqual({ tab: "published", q: "English Night", cursor });
});

test("links leave defaults out and return to the first page when the view changes", () => {
  const current = { tab: "rejected" as const, q: "night", cursor };
  expect(moderationQueueQuery(current, { tab: "review" })).toEqual({ q: "night" });
  expect(moderationQueueQuery(current, { cursor })).toEqual({
    tab: "rejected",
    q: "night",
    cursor: encodeKeysetCursor(cursor),
  });
});
