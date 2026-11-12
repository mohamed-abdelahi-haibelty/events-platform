import { afterEach, expect, test, vi } from "vitest";

import { waitForSchemaClone } from "../../scripts/neon-operations";

afterEach(() => vi.useRealTimers());
const operation = (status: string) =>
  JSON.stringify([{ branch_id: "br_preview", action: "apply_schema_from_branch", status }]);

test("waits for the schema copy before returning a usable branch", async () => {
  vi.useFakeTimers();
  const neon = vi
    .fn()
    .mockResolvedValueOnce(operation("running"))
    .mockResolvedValueOnce(operation("finished"));
  const ready = waitForSchemaClone(neon, "br_preview");
  await vi.advanceTimersByTimeAsync(2_000);
  await expect(ready).resolves.toBeUndefined();
  expect(neon).toHaveBeenCalledTimes(2);
});

test("fails immediately when schema copying fails", async () => {
  await expect(
    waitForSchemaClone(vi.fn().mockResolvedValue(operation("failed")), "br_preview"),
  ).rejects.toThrow("Neon schema copy failed");
});

test("bounds waiting when the operation is missing or never completes", async () => {
  vi.useFakeTimers();
  const pending = waitForSchemaClone(vi.fn().mockResolvedValue("[]"), "br_preview");
  const rejected = expect(pending).rejects.toThrow("Timed out waiting for the Neon schema copy");
  await vi.runAllTimersAsync();
  await rejected;
});
