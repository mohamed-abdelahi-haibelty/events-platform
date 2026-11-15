import { expect, it, vi } from "vitest";

import { canReloadNow, holdReload, whenReloadAllowed } from "./reload-guard";

it("allows a reload only once every hold is released, then runs the waiting refresh once", () => {
  expect(canReloadNow()).toBe(true);
  const releaseScan = holdReload();
  const releaseForm = holdReload();
  const refresh = vi.fn();
  whenReloadAllowed(refresh);
  expect(canReloadNow()).toBe(false);

  releaseScan();
  releaseScan();
  expect(canReloadNow()).toBe(false);
  expect(refresh).not.toHaveBeenCalled();

  releaseForm();
  expect(canReloadNow()).toBe(true);
  expect(refresh).toHaveBeenCalledTimes(1);
  holdReload()();
  expect(refresh).toHaveBeenCalledTimes(1);
});

it("runs immediately when nothing holds the page", () => {
  const refresh = vi.fn();
  whenReloadAllowed(refresh);
  expect(refresh).toHaveBeenCalledTimes(1);
});
