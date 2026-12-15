import { expect } from "@playwright/test";
import { test } from "./helpers/security-fixture";

test("the home page renders its upcoming-events heading", async ({ page }) => {
  const response = await page.goto("/fr");
  expect(response?.status()).toBe(200);
  // "N événements à venir en Mauritanie", or the zero form, depending on the data.
  await expect(page.getByRole("heading", { level: 1 })).toContainText("en Mauritanie");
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
