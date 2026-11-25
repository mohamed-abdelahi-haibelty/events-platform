import { expect, test, type APIResponse } from "@playwright/test";

test.skip(
  ({ baseURL }) => process.env.DEPLOYMENT_ENV !== "production" || baseURL !== "https://events.mr",
  "Cloudflare fronts the canonical production domain",
);

function expectBypass(response: APIResponse) {
  expect(response.headers()["cf-ray"]).toBeTruthy();
  expect(response.headers()["cf-cache-status"]).toMatch(/^(DYNAMIC|BYPASS)$/);
}

test("the proxy upgrades HTTP and preserves the canonical HTTPS redirect", async ({ request }) => {
  for (const url of ["http://www.events.mr/fr", "https://www.events.mr/fr"]) {
    const response = await request.get(url, { maxRedirects: 0 });
    expect(response.status()).toBe(308);
    expect(response.headers()["location"]).toBe("https://events.mr/fr");
    expect(response.headers()["cf-ray"]).toBeTruthy();
  }
});

test("Cloudflare passes HTML and the worker through and caches immutable build assets", async ({
  request,
}) => {
  const home = await request.get("/fr");
  const html = await home.text();
  expect(home.status()).toBe(200);
  expectBypass(home);
  expect(html).toContain('<link rel="canonical" href="https://events.mr/fr"');
  expect(html).toContain('hrefLang="ar"');
  expect(html).not.toContain("static.cloudflareinsights.com");

  const asset = html.match(/(?:src|href)="(\/_next\/static\/[^"?]+\.(?:css|js))"/)?.[1];
  if (!asset) throw new Error("The page references no immutable Next.js asset");
  await expect(async () => {
    const response = await request.get(asset);
    expect(response.status()).toBe(200);
    expect(response.headers()["cache-control"]).toContain("immutable");
    expect(response.headers()["cf-cache-status"]).toBe("HIT");
  }).toPass({ timeout: 10_000 });

  const worker = await request.get("/sw.js");
  expect(worker.status()).toBe(200);
  expectBypass(worker);
  expect(worker.headers()["cache-control"]).toBe("no-cache");
});

test("Cloudflare forwards crawler and scanner traffic and keeps private paths out of cache", async ({
  request,
}) => {
  // The production catalogue can be empty. Visit a published event if one is
  // listed, and exercise the event route's real crawler 404 otherwise.
  const sitemap = await request.get("/sitemap.xml");
  expect(sitemap.status()).toBe(200);
  const event = (await sitemap.text()).match(
    /<loc>(https:\/\/events\.mr\/fr\/evenements\/[a-z0-9-]+)<\/loc>/,
  )?.[1];
  const detail = await request.get(event ?? "/fr/evenements/smoke-missing-event", {
    headers: { "User-Agent": "Google-InspectionTool" },
  });
  expect(detail.status()).toBe(event ? 200 : 404);
  expectBypass(detail);
  const html = await detail.text();
  expect(html).toContain(event ? 'property="og:image"' : 'name="robots" content="noindex"');

  const privatePage = await request.get("/fr/carte/smoke-missing-card", {
    headers: { "User-Agent": "Google-InspectionTool" },
  });
  expect(privatePage.headers()["x-robots-tag"]).toContain("noindex");
  expectBypass(privatePage);
  expect(privatePage.headers()["cache-control"]).toContain("no-store");

  const sync = await request.post("/api/scan/019ca0e7-85a0-7c11-ae21-f0f58f4da001/sync", {
    data: { cursor: null, attempts: [] },
  });
  expect(sync.status()).toBe(403);
  expect(sync.headers()["x-vercel-id"]).toBeTruthy();
  expect(sync.headers()["cf-mitigated"]).toBeUndefined();
  expect(sync.headers()["cache-control"]).toContain("no-store");
});

test("Cloudflare serves the sign-in code form and lets its Turnstile widget load", async ({
  page,
}) => {
  const response = await page.goto("/fr/connexion");
  expect(response?.status()).toBe(200);
  expect(await response?.headerValue("cf-ray")).toBeTruthy();
  await expect(page.locator('input[type="email"]')).toBeVisible();
  // Turnstile mounts its iframe in a closed shadow root, so check the frame list.
  await expect(page.locator('input[name="cf-turnstile-response"]')).toBeAttached({
    timeout: 20_000,
  });
  await expect
    .poll(
      () =>
        page
          .frames()
          .some((frame) =>
            frame.url().startsWith("https://challenges.cloudflare.com/cdn-cgi/challenge-platform/"),
          ),
      { timeout: 20_000 },
    )
    .toBe(true);
});
