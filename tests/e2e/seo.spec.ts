import { expect, type APIRequestContext } from "@playwright/test";
import { test } from "./helpers/security-fixture";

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

for (const locale of ["fr", "ar", "en"] as const) {
  test(`all static public pages have distinct complete metadata (${locale})`, async ({
    request,
  }) => {
    const paths =
      locale === "fr"
        ? [
            "",
            "/evenements",
            "/a-propos",
            "/sponsors",
            "/contact",
            "/confidentialite",
            "/conditions",
          ]
        : ["", "/events", "/about", "/sponsors", "/contact", "/privacy", "/terms"];
    const titles = new Set<string>();
    const descriptions = new Set<string>();
    for (const path of paths) {
      const response = await request.get(`/${locale}${path}`, {
        headers: { "User-Agent": "WhatsApp/2.24" },
      });
      expect(response.status()).toBe(200);
      const html = await response.text();
      const title = /<title>([^<]+)<\/title>/.exec(html)?.[1];
      const description = /<meta name="description" content="([^"]+)"/.exec(html)?.[1];
      expect(title).toBeTruthy();
      expect(description).toBeTruthy();
      expect(titles.has(title ?? "")).toBe(false);
      expect(descriptions.has(description ?? "")).toBe(false);
      titles.add(title ?? "");
      descriptions.add(description ?? "");
      expect([...html.matchAll(/rel="canonical"/g)]).toHaveLength(1);
      for (const lang of ["fr", "ar", "en", "x-default"])
        expect(html).toContain(`hrefLang="${lang}"`);
      expect(html).toContain('property="og:image"');
    }
  });
}

test("limited crawlers receive a real 404 for missing public records", async ({ request }) => {
  for (const path of [
    "/fr/evenements/missing-event",
    "/fr/organisateurs/missing-organizer",
    "/fr/evenements/ville/missing-city",
  ]) {
    const response = await request.get(path, {
      headers: { "User-Agent": "Google-InspectionTool" },
    });
    expect(response.status()).toBe(404);
    expect(await response.text()).toContain('name="robots" content="noindex"');
  }
});
