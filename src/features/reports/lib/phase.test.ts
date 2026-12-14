import { describe, expect, test } from "vitest";

import { reportPhase } from "./phase";

const event = {
  status: "published" as const,
  startsAt: new Date("2026-12-20T09:00:00Z"),
  endsAt: new Date("2026-12-21T18:00:00Z"),
};

describe("reportPhase", () => {
  test("is upcoming before the start", () => {
    expect(reportPhase(event, new Date("2026-12-20T08:59:59Z"))).toBe("upcoming");
  });

  test("is live from the start to the end, both included", () => {
    expect(reportPhase(event, event.startsAt)).toBe("live");
    expect(reportPhase(event, new Date("2026-12-21T02:00:00Z"))).toBe("live");
    expect(reportPhase(event, event.endsAt)).toBe("live");
  });

  test("is ended after the end", () => {
    expect(reportPhase(event, new Date("2026-12-21T18:00:01Z"))).toBe("ended");
  });

  test("is cancelled whatever the time", () => {
    const cancelled = { ...event, status: "cancelled" as const };
    expect(reportPhase(cancelled, new Date("2026-12-19T00:00:00Z"))).toBe("cancelled");
    expect(reportPhase(cancelled, new Date("2026-12-22T00:00:00Z"))).toBe("cancelled");
  });
});
