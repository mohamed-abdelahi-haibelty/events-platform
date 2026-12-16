import { expect, test } from "vitest";

import { encodeKeysetCursor } from "@/lib/keyset-cursor";

import { moderationQueueQuery, parseModerationQueueParams, startUrgency } from "./moderation-queue";

const cursor = { at: "2026-11-16T10:00:00.123456Z", id: "0196f1e4-7a7b-7c3d-8e9f-a0b1c2d3e4f5" };

test("defaults to the review tab, no search and the first page", () => {
  expect(parseModerationQueueParams({})).toEqual({
    tab: "review",
    q: "",
    sort: "waiting",
    cursor: null,
  });
  expect(parseModerationQueueParams({ tab: "drafts", sort: "random", cursor: "garbage" })).toEqual({
    tab: "review",
    q: "",
    sort: "waiting",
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
  ).toEqual({ tab: "published", q: "English Night", sort: "waiting", cursor });
});

test("the review tab can be ordered by start date; other tabs ignore the order", () => {
  expect(parseModerationQueueParams({ sort: "soonest" }).sort).toBe("soonest");
  expect(parseModerationQueueParams({ tab: "published", sort: "soonest" }).sort).toBe("waiting");
  const current = parseModerationQueueParams({ sort: "soonest" });
  expect(moderationQueueQuery(current, {})).toEqual({ sort: "soonest" });
  expect(moderationQueueQuery(current, { tab: "rejected" })).toEqual({ tab: "rejected" });
  expect(moderationQueueQuery(current, { sort: "waiting" })).toEqual({});
});

test("an event starting within 48 hours, or already started, is flagged", () => {
  const now = new Date("2026-12-16T12:00:00Z");
  const hours = (count: number) => new Date(now.getTime() + count * 3_600_000);
  expect(startUrgency(hours(-1), now)).toBe("started");
  expect(startUrgency(now, now)).toBe("started");
  expect(startUrgency(hours(1), now)).toBe("soon");
  expect(startUrgency(hours(48), now)).toBe("soon");
  expect(startUrgency(hours(48.01), now)).toBeNull();
});

test("links leave defaults out and return to the first page when the view changes", () => {
  const current = { tab: "rejected" as const, q: "night", sort: "waiting" as const, cursor };
  expect(moderationQueueQuery(current, { tab: "review" })).toEqual({ q: "night" });
  expect(moderationQueueQuery(current, { cursor })).toEqual({
    tab: "rejected",
    q: "night",
    cursor: encodeKeysetCursor(cursor),
  });
});
