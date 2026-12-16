import { describe, expect, test } from "vitest";

import { isCallLate, statusesOf, supportParamsSchema, supportQuery } from "./list";

const query = (input: Record<string, string>) => supportQuery(supportParamsSchema.parse(input));

describe("the support list's address", () => {
  test("opens on what is left to do, and leaves the defaults out", () => {
    expect(supportParamsSchema.parse({})).toMatchObject({ view: "list", status: "todo" });
    expect(query({})).toEqual({});
    expect(query({ status: "todo", sort: "priority" })).toEqual({});
    expect(query({ status: "all", sort: "newest" })).toEqual({ status: "all" });
  });

  test("keeps filters, search, order and page for the way back", () => {
    const kept = { status: "new", kind: "sponsorship", owner: "none", q: "pod", sort: "oldest" };
    expect(query({ ...kept, cursor: "abc", back: "1" })).toEqual({
      ...kept,
      cursor: "abc",
      back: "1",
    });
  });

  test("the board shows every stage: it carries no status, search or page", () => {
    expect(query({ view: "board", status: "closed", kind: "other", q: "pod" })).toEqual({
      view: "board",
      kind: "other",
    });
  });

  test("each view covers its statuses", () => {
    expect(statusesOf("todo")).toEqual(["new", "contacted", "proposal_sent"]);
    expect(statusesOf("finished")).toEqual(["won", "lost", "closed"]);
    expect(statusesOf("new")).toEqual(["new"]);
    expect(statusesOf("contacted")).toEqual(["contacted"]);
    expect(statusesOf("all")).toHaveLength(6);
  });
});

test("a new request is late once the promised day has passed", () => {
  const now = new Date("2026-12-16T10:00:00Z");
  const at = (iso: string) => new Date(iso);
  expect(isCallLate({ status: "new", createdAt: at("2026-12-15T10:00:00Z") }, now)).toBe(false);
  expect(isCallLate({ status: "new", createdAt: at("2026-12-15T09:59:00Z") }, now)).toBe(true);
  expect(isCallLate({ status: "contacted", createdAt: at("2026-12-01T10:00:00Z") }, now)).toBe(
    false,
  );
});
