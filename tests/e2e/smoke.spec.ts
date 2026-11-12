import { expect, test } from "@playwright/test";

import { APP_NAME } from "../../src/lib/config";

test("the placeholder home page renders", async ({ page }) => {
  const response = await page.goto("/");
  expect(response?.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1, name: APP_NAME, exact: true })).toBeVisible();
});

test("the health endpoint is live and identifies the build", async ({ request }) => {
  const response = await request.get("/api/health");
  expect(response.status()).toBe(200);
  expect(response.headers()["cache-control"]).toContain("no-store");
  expect(response.headers()["x-powered-by"]).toBeUndefined();
  expect(await response.json()).toEqual({
    status: "ok",
    commit: expect.stringMatching(/^[a-f0-9]{40}$/),
  });
});
