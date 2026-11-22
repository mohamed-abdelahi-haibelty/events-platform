import { describe, expect, test } from "vitest";

import { DATA_REQUEST_DUE_DAYS } from "@/lib/config";

import { canStart, canClose, dueAtFrom, dueState } from "./requests";

const now = new Date("2026-11-22T10:00:00Z");

describe("data request rules", () => {
  test("the due date is the legal time limit after the request", () => {
    expect(DATA_REQUEST_DUE_DAYS).toBe(30);
    expect(dueAtFrom(now).toISOString()).toBe("2026-12-22T10:00:00.000Z");
  });

  test("overdue, due soon (5 days) or on time; a closed request is never late", () => {
    const open = (dueAt: string) => ({ status: "open" as const, dueAt: new Date(dueAt) });
    expect(dueState(open("2026-11-22T09:59:59Z"), now)).toBe("overdue");
    expect(dueState(open("2026-11-27T10:00:00Z"), now)).toBe("due_soon");
    expect(dueState(open("2026-11-27T10:00:01Z"), now)).toBe("on_time");
    expect(dueState({ status: "closed", dueAt: new Date("2026-01-01T00:00:00Z") }, now)).toBe(
      "closed",
    );
  });

  test("start only from open; close from open or in progress", () => {
    expect(canStart("open")).toBe(true);
    expect(canStart("in_progress")).toBe(false);
    expect(canStart("closed")).toBe(false);
    expect(canClose("open")).toBe(true);
    expect(canClose("in_progress")).toBe(true);
    expect(canClose("closed")).toBe(false);
  });
});
