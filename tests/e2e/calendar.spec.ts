import { expect, type Page } from "@playwright/test";
import { test } from "./helpers/security-fixture";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

import { getTestDatabaseUrl } from "../helpers/db";
import { CALENDAR_FIXTURES as F } from "../helpers/calendar-fixtures";
import { authenticate } from "./helpers/auth";
import { BASE_UI_FOCUS_GUARDS, expectNoAccessibilityViolations } from "./helpers/axe";
import { eventTranslations } from "../../src/db/schema/events";
import { user } from "../../src/db/schema/auth";
import { domains } from "../../src/db/schema/taxonomy";
import { userInterests } from "../../src/db/schema/user-interests";

// These journeys need the synthetic calendar seeded by the local browser-test server.
test.skip(Boolean(process.env.BASE_URL), "Local fixture journeys");

function openDatabase() {
  const pool = new Pool({ connectionString: getTestDatabaseUrl(), max: 1 });
  return { db: drizzle(pool), close: () => pool.end() };
}

const results = (page: Page) => page.locator("#calendar-results");
const cardTitles = (page: Page) => results(page).locator("li[data-card-position] h3");

async function expectOnlyMatch(page: Page) {
  await expect(cardTitles(page)).toHaveText([F.match]);
}

test("three filters combine, survive a reload and a shared URL", async ({ page, browser }) => {
  await page.goto("/fr/evenements");
  await page.getByRole("link", { name: /^Filtres/ }).click();
  const sheet = page.getByRole("dialog", { name: "Filtres" });
  await expect(sheet).toBeVisible();
  await sheet.getByText("Santé", { exact: true }).click();
  await sheet.getByText("Kiffa", { exact: true }).click();
  await sheet.getByRole("checkbox", { name: /^Cherche des sponsors/ }).check();
  await sheet.getByRole("button", { name: "Voir les événements" }).click();

  await expect(page).toHaveURL(/domain=sante/);
  await expect(page).toHaveURL(/city=kiffa/);
  await expect(page).toHaveURL(/sponsors=1/);
  await expectOnlyMatch(page);
  await expect(page.getByRole("link", { name: /^Filtres · 3/ })).toBeVisible();

  await page.reload();
  await expectOnlyMatch(page);

  const fresh = await browser.newContext();
  const shared = await fresh.newPage();
  await shared.goto(page.url());
  await expectOnlyMatch(shared);
  await fresh.close();

  // Removing one chip keeps the others.
  await page.getByRole("link", { name: "Retirer le filtre : Cherche des sponsors" }).click();
  await expect(cardTitles(page)).toHaveText([F.match, F.noSponsors]);
});

for (const { locale, path, filters, custom, from, apply } of [
  {
    locale: "fr",
    path: "/fr/evenements",
    filters: /^Filtres/,
    custom: "Choisir…",
    from: "Du",
    apply: "Voir les événements",
  },
  {
    locale: "ar",
    path: "/ar/events",
    filters: /^التصفية/,
    custom: "اختيار…",
    from: "من",
    apply: "عرض الفعاليات",
  },
] as const)
  test(`the date picker sets a custom range in ${locale} at 360px`, async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto(path);
    await page.getByRole("link", { name: filters }).click();
    const sheet = page.getByRole("dialog");
    await sheet.getByText(custom, { exact: true }).click();
    await sheet.getByRole("button", { name: new RegExp(`^${from}`) }).click();
    const grid = page.getByRole("grid");
    await expect(grid).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
    await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished)));
    await page.screenshot({ path: `test-results/date-picker-${locale}.png` });
    await expectNoAccessibilityViolations(page, { exclude: BASE_UI_FOCUS_GUARDS });
    await grid.getByRole("button", { name: /\b15\b/ }).click();
    await expect(grid).toBeHidden();
    // The sheet stays open on a phone until the filters are applied.
    await sheet.getByRole("button", { name: apply }).click();
    await expect(page).toHaveURL(/date=custom/);
    await expect(page).toHaveURL(/from=\d{4}-\d{2}-15/);
  });

test("on a desktop screen the calendar and the landing pages follow the design", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/fr/evenements");
  // The title heads the results column; the filters beside it apply on change.
  const title = page.getByRole("heading", { level: 1, name: "Événements" });
  const panel = page.locator("#filters");
  await expect(title).toBeVisible();
  await expect(cardTitles(page).first()).toBeVisible();
  const [titleBox, panelBox] = await Promise.all([title.boundingBox(), panel.boundingBox()]);
  expect(titleBox && panelBox && titleBox.x > panelBox.x + panelBox.width).toBe(true);
  expect(titleBox && panelBox && Math.abs(titleBox.y - panelBox.y) < 24).toBe(true);
  await expect(panel.getByRole("button", { name: "Voir les événements" })).toBeHidden();
  await expectNoAccessibilityViolations(page);

  // A city page: a hero tile with the kind, three cards per row, the explore tile.
  await page.goto("/fr/evenements/ville/nouakchott");
  await expect(page.getByText("Ville", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("heading", { level: 2, name: "Explorer les événements" }),
  ).toBeVisible();
  await expect(
    page.getByRole("navigation", { name: "Explorer les événements" }).getByRole("link").first(),
  ).toBeVisible();
  await expectNoAccessibilityViolations(page);
});

test("filters work without JavaScript", async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto("/fr/evenements");
  await page.getByRole("link", { name: /^Filtres/ }).click();
  const panel = page.locator("#filters");
  await expect(panel).toBeVisible();
  await panel.getByText("Culture et arts", { exact: true }).click();
  await panel.getByText("Kiffa", { exact: true }).click();
  await panel.getByRole("button", { name: "Voir les événements" }).click();
  await expect(page).toHaveURL(/domain=culture-arts/);
  await expect(cardTitles(page)).toHaveText([F.otherDomain]);
  await page.getByRole("link", { name: "Tout effacer" }).click();
  await expect(page).not.toHaveURL(/domain=/);
  await context.close();
});

test("unpublished and past events stay out of the upcoming list; past events have their own view", async ({
  page,
}) => {
  await page.goto("/fr/evenements?domain=sante");
  await expect(cardTitles(page)).toHaveText([F.match, F.noSponsors, F.otherCity]);
  await expect(results(page)).not.toContainText(F.draft);
  await page.getByRole("link", { name: "Passés", exact: true }).click();
  await expect(page).toHaveURL(/past=1/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Événements passés");
  await expect(page.getByText("Aucun événement ne correspond à votre recherche.")).toBeVisible();
  // An empty result still offers events.
  await expect(page.getByRole("heading", { name: "D’autres événements à venir" })).toBeVisible();
  await page.goto("/fr/evenements?past=1");
  await expect(cardTitles(page)).toContainText([F.past]);
});

test("load more keeps the loaded cards and lands on the first new one", async ({ page }) => {
  await page.goto("/fr/evenements");
  await expect(cardTitles(page)).toHaveCount(12);
  await page.getByRole("link", { name: "Voir plus d’événements" }).click();
  await expect(page).toHaveURL(/cursor=.*#next-events$/);
  const total = await cardTitles(page).count();
  expect(total).toBeGreaterThan(12);
  const titles = await cardTitles(page).allTextContents();
  expect(new Set(titles).size).toBe(total);
  await expect(page.locator("#next-events")).toHaveAttribute("data-card-position", "12");
});

test("a repeat visit is served from cache, without a database query", async ({ page }) => {
  const url = "/fr/evenements?city=akjoujt&type=ceremonie";
  await page.goto(url);
  await expect(cardTitles(page)).toHaveText([F.cacheProbe]);
  const { db, close } = openDatabase();
  try {
    // A change the cache cannot know about (no tag invalidation): the page must keep the
    // cached title, which proves the repeat visit ran no query.
    await db
      .update(eventTranslations)
      .set({ title: "Titre modifié en base" })
      .where(eq(eventTranslations.title, F.cacheProbe));
    await page.reload();
    await expect(cardTitles(page)).toHaveText([F.cacheProbe]);
  } finally {
    await db
      .update(eventTranslations)
      .set({ title: F.cacheProbe })
      .where(eq(eventTranslations.title, "Titre modifié en base"));
    await close();
  }
});

test("a search narrows the list, stays in the address and is cleared with its chip", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/fr/evenements");
  const field = page.getByRole("searchbox", { name: "Rechercher un événement" });
  await field.fill(F.match.toUpperCase());
  await field.press("Enter");
  await expect(page).toHaveURL(/[?&]q=/);
  await expect(cardTitles(page).first()).toHaveText(F.match);
  await expect(results(page).getByRole("status")).toHaveText(/^\d+ événements?$/);
  await page.getByRole("link", { name: /^Retirer le filtre/ }).click();
  await expect(page).not.toHaveURL(/q=/);
  await expect(field).toHaveValue("");

  // Nothing found: the title keeps its place beside the filters, and other events follow.
  await page.goto("/fr/evenements?q=introuvable");
  await expect(page.getByText("Aucun événement ne correspond à votre recherche.")).toBeVisible();
  const [title, search] = await Promise.all([
    page.getByRole("heading", { level: 1 }).boundingBox(),
    field.boundingBox(),
  ]);
  expect(title && search && search.y - (title.y + title.height) < 40).toBe(true);
});

test("for you: signed out explains itself, asks to sign in and shows events", async ({ page }) => {
  await page.goto("/fr/evenements?view=for-you");
  await expect(
    page.getByRole("heading", { name: "Les événements qui vous ressemblent" }),
  ).toBeVisible();
  await expect(page.locator("#filters")).toHaveCount(0);
  await expect(page.locator("li[data-card-position]").first()).toBeVisible();
  const signIn = page.getByRole("link", { name: "Se connecter ou créer un compte" });
  await expect(signIn).toHaveAttribute("href", /next=%2Ffr%2Fevenements%3Fview%3Dfor-you/);
});

test("for you shows the reader's domains and is never publicly cacheable", async ({ page }) => {
  const email = await authenticate(page);
  const { db, close } = openDatabase();
  try {
    await page.goto("/fr/evenements?view=for-you");
    await expect(
      page.getByRole("heading", { name: "Dites-nous ce qui vous intéresse" }),
    ).toBeVisible();

    const [account] = await db
      .select({ id: user.id })
      .from(user)
      .where(eq(user.email, email))
      .limit(1);
    const [culture] = await db
      .select({ id: domains.id })
      .from(domains)
      .where(eq(domains.slug, "culture-arts"))
      .limit(1);
    if (!account || !culture) throw new Error("Missing fixture rows");
    await db.insert(userInterests).values({ userId: account.id, domainId: culture.id });

    const response = await page.goto("/fr/evenements?view=for-you");
    await expect(cardTitles(page)).toHaveText([F.otherDomain]);
    await expect(page.getByText(/^Selon vos domaines/)).toContainText("Culture et arts");
    await expect(results(page).getByText("Vous suivez Culture et arts")).toBeVisible();
    expect(response?.headers()["cache-control"] ?? "").not.toMatch(/public|s-maxage/);
    expect(response?.headers()["cache-control"] ?? "").toMatch(/private|no-store|no-cache/);
  } finally {
    await close();
  }
});

for (const { locale, path } of [
  { locale: "fr", path: "/fr/evenements" },
  { locale: "ar", path: "/ar/events" },
] as const)
  test(`calendar is accessible in ${locale} at 360px without horizontal overflow`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto(`${path}?sponsors=1`);
    await expect(cardTitles(page).first()).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
    // The bottom bar fades in; audit the settled page, not a frame of the entrance.
    await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished)));
    await expectNoAccessibilityViolations(page);
  });
