import { expect, test } from "vitest";

import { countPending } from "./pending";

test("each waiting item counts once: reminders are subsets of their queue", () => {
  expect(
    countPending([
      { key: "organizers", path: "/admin/organizers", count: 2 },
      { key: "moderation", path: "/admin/moderation", count: 3 },
      { key: "claims", path: "/admin/events", count: 1 },
      { key: "options", path: "/admin/options", count: 0 },
      { key: "cardRequests", path: "/admin/templates", count: 2 },
      { key: "support", path: "/admin/support", count: 4 },
      { key: "followUps", path: "/admin/support", count: 2 },
      { key: "dataRequests", path: "/admin/data-requests", count: 1 },
      { key: "dataRequestsDue", path: "/admin/data-requests", count: 1 },
    ]),
  ).toEqual({
    total: 13,
    byPath: {
      "/admin/organizers": 2,
      "/admin/moderation": 3,
      "/admin/events": 1,
      "/admin/options": 0,
      "/admin/templates": 2,
      "/admin/support": 4,
      "/admin/data-requests": 1,
    },
    urgent: { "/admin/data-requests": 1 },
  });
});

test("a queue without a page still counts in the total", () => {
  expect(countPending([{ key: "claims", path: null, count: 2 }])).toEqual({
    total: 2,
    byPath: {},
    urgent: {},
  });
});

test("nothing waiting", () => {
  expect(countPending([])).toEqual({ total: 0, byPath: {}, urgent: {} });
});

test("a personal-data request due soon or late marks its page urgent", () => {
  expect(
    countPending([
      { key: "dataRequests", path: "/admin/data-requests", count: 3 },
      { key: "dataRequestsDue", path: "/admin/data-requests", count: 0 },
    ]).urgent,
  ).toEqual({});
});
