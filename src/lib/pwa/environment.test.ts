import { expect, it } from "vitest";

import { isServiceWorkerEnabled } from "./environment";

it("registers the worker on production, preview and the browser-test build only", () => {
  expect(isServiceWorkerEnabled("production")).toBe(true);
  expect(isServiceWorkerEnabled("preview")).toBe(true);
  expect(isServiceWorkerEnabled("test")).toBe(true);
  expect(isServiceWorkerEnabled("development")).toBe(false);
  expect(isServiceWorkerEnabled(undefined)).toBe(false);
});
