import { expect, test, vi } from "vitest";

import { runCronSteps } from "./run-steps";

test("a failing step is reported and the following steps still run", async () => {
  const lines: string[] = [];
  vi.spyOn(console, "log").mockImplementation((line: string) => lines.push(line));
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  const later = vi.fn(async () => ({ purged: 2 }));
  const result = await runCronSteps(
    "daily",
    [
      { name: "broken", run: () => Promise.reject(new Error("database unavailable")) },
      { name: "later", run: later },
    ],
    new Date("2026-03-01T03:00:00.000Z"),
  );
  expect(later).toHaveBeenCalledOnce();
  expect(result).toMatchObject({
    ok: false,
    steps: [
      { step: "broken", ok: false },
      { step: "later", ok: true, purged: 2 },
    ],
  });
  const summary = lines.map((line) => JSON.parse(line) as Record<string, unknown>).at(-1);
  expect(summary).toMatchObject({
    event: "cron_run_completed",
    processed: 2,
    succeeded: 1,
    failed: 1,
    steps: [{ step: "broken" }, { step: "later" }],
  });
});
