import { expect, test, type APIRequestContext } from "@playwright/test";

async function discover(request: APIRequestContext) {
  const response = await request.get("/sitemap.xml");
  expect(response.status()).toBe(200);
  const xml = await response.text();
  const event = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)]
    .map((match) => match[1])
    .find((url) => url && /\/fr\/evenements\/[^/]+$/.test(url) && !url.endsWith("/ce-mois"));
  expect(event, "Synthetic preview/local catalogue has an event").toBeTruthy();
  return { event: new URL(event ?? "https://invalid.test").pathname, xml };
}

for (const locale of ["fr", "ar"] as const) {
  test(`event metadata and safe structured data are present in initial HTML (${locale})`, async ({
    request,
    page,
  }) => {
    const { event } = await discover(request);
    const path = locale === "fr" ? event : event.replace("/fr/evenements/", "/ar/events/");
    const response = await request.get(path, { headers: { "User-Agent": "WhatsApp/2.24" } });
    const html = await response.text();
    expect(html).toContain("application/ld+json");
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto(path);
    await expect(page.locator('link[rel="canonical"]')).toHaveCount(1);
    for (const language of ["fr", "ar", "en", "x-default"])
      await expect(page.locator(`link[hreflang="${language}"]`)).toHaveCount(1);
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute("content", /^https?:/);
    await expect(page.locator('meta[property="og:image:width"]')).toHaveAttribute(
      "content",
      "1200",
    );
    await expect(page.locator('meta[property="og:image:height"]')).toHaveAttribute(
      "content",
      "630",
    );
    const blocks = [
      ...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g),
    ].map((match) => JSON.parse(match[1] ?? "null"));
    const events = blocks.filter((block) => block["@type"] === "Event");
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      name: expect.any(String),
      location: { "@type": "Place" },
      eventStatus: expect.stringContaining("Event"),
      startDate: expect.stringMatching(/[+-]\d\d:\d\d$/),
    });
    expect(blocks.some((block) => block["@type"] === "BreadcrumbList")).toBe(true);
    await expect(
      page.getByRole("navigation", { name: locale === "fr" ? "Fil d’Ariane" : "مسار التنقل" }),
    ).toBeVisible();
    await page.screenshot({
      path: `test-results/seo-event-${locale}-${test.info().project.name}.png`,
      fullPage: true,
    });
  });

  test(`landing renders at 360px with internal links and filter canonical (${locale})`, async ({
    request,
    page,
  }) => {
    const { xml } = await discover(request);
    const segment = locale === "fr" ? "evenements/ville" : "events/city";
    const cityUrl = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)]
      .map((match) => match[1])
      .find((url) => url?.includes(`/${locale}/${segment}/`));
    expect(cityUrl).toBeTruthy();
    const path = new URL(cityUrl ?? "https://invalid.test").pathname;
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto(path);
    await expect(page.locator("h1")).toHaveCount(1);
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /index, follow/);
    const slug = path.split("/").at(-1);
    const calendar = locale === "fr" ? "/fr/evenements" : "/ar/events";
    await page.screenshot({
      path: `test-results/seo-landing-${locale}-${test.info().project.name}.png`,
      fullPage: true,
    });
    await page.goto(`${calendar}?city=${slug}`);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
      "href",
      new RegExp(`${path}$`),
    );
    await page.goto(`${calendar}?city=${slug}&sponsors=1`);
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "noindex, follow");
  });
}

test("private routes exclude indexing even when redirected to sign in", async ({ request }) => {
  const response = await request.get("/fr/profil", { maxRedirects: 0 });
  expect(response.headers()["x-robots-tag"]).toContain("noindex");
});
