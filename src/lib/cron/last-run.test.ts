import { describe, expect, test } from "vitest";

import { parseCronRun, summarizeCronRun } from "./last-run";

describe("cron run summary", () => {
  test("records when, how long and which steps failed", () => {
    const summary = summarizeCronRun(
      [
        { step: "auth-purge", ok: true, durationMs: 5, deleted: 3 },
        { step: "reminders", ok: false, durationMs: 9 },
      ],
      new Date("2026-11-21T05:00:00.000Z"),
      new Date("2026-11-21T05:00:04.200Z"),
    );
    expect(summary).toEqual({
      at: "2026-11-21T05:00:04.200Z",
      ok: false,
      durationMs: 4200,
      steps: 2,
      failed: ["reminders"],
    });
    expect(parseCronRun(JSON.stringify(summary))).toEqual(summary);
  });

  test("an unreadable stored value reads as no run", () => {
    expect(parseCronRun(null)).toBeNull();
    expect(parseCronRun("{not json")).toBeNull();
    expect(parseCronRun(JSON.stringify({ at: "yesterday" }))).toBeNull();
  });
});
