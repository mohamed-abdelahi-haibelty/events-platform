import { expect, test } from "@playwright/test";

test("the deployed schema is ready on the expected commit", async ({ request }) => {
  const response = await request.get("/api/health?db=1", { timeout: 30_000 });
  expect(response.status()).toBe(200);
  expect(response.headers()["cache-control"]).toContain("no-store");
  expect(await response.json()).toEqual({
    status: "ok",
    database: "ok",
    commit: process.env.EXPECTED_COMMIT,
  });
});

test("indexing policy matches the deployment environment", async ({ request }) => {
  for (const path of ["/", "/api/health"]) {
    const response = await request.get(path);
    expect(response.status()).toBe(200);
    const robots = response.headers()["x-robots-tag"] ?? "";
    if (process.env.DEPLOYMENT_ENV === "preview") {
      expect(robots).toContain("noindex");
    } else {
      expect(robots).not.toContain("noindex");
    }
  }
});
