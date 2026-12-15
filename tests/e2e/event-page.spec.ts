import { readFile } from "node:fs/promises";

import { expect, type Page } from "@playwright/test";
import { test } from "./helpers/security-fixture";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

import { getTestDatabaseUrl } from "../helpers/db";
import { EVENT_PAGE_FIXTURES as F } from "../helpers/event-page-fixtures";
import { expectNoAccessibilityViolations } from "./helpers/axe";
import { eventTranslations } from "../../src/db/schema/events";
import fr from "../../src/messages/fr.json";

// These journeys need the synthetic event pages seeded by the local browser-test server.
test.skip(Boolean(process.env.BASE_URL), "Local fixture journeys");

const MAIN = `/fr/evenements/${F.main.slug}`;
const heading = (page: Page) => page.getByRole("heading", { level: 1 });

test("a shared link opens the event directly, with everything about it, without signing in", async ({
  browser,
}) => {
  // A fresh context, as when the link is opened from WhatsApp.
  const context = await browser.newContext();
  const page = await context.newPage();
  const response = await page.goto(`${MAIN}?utm_source=whatsapp`);
  expect(response?.status()).toBe(200);
  await expect(page).toHaveURL(new RegExp(`${F.main.slug}\\?utm_source=whatsapp$`));
  await expect(heading(page)).toHaveText(F.main.title);
  for (const item of F.main.programme) await expect(page.getByText(item)).toBeVisible();
  await expect(page.getByText(F.main.venue).first()).toBeVisible();
  await expect(page.getByText(F.main.audience)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Jours et horaires" })).toBeVisible();
  await expect(page.getByText("Organisateur", { exact: true })).toBeVisible();
  // Organizer website: present, in a new tab, without access to this page.
  const website = page.getByRole("link", { name: /Site de l’organisateur/ });
  await expect(website).toHaveAttribute("href", F.organizer.website);
  await expect(website).toHaveAttribute("target", "_blank");
  await expect(website).toHaveAttribute("rel", /noopener/);
  // Sponsors: the contact name, never the private email.
  await expect(page.getByText(`Contact : ${F.main.sponsorName}`)).toBeVisible();
  expect(await page.content()).not.toContain(F.main.sponsorEmail);
  await expect(page.getByText("5 inscrits")).toBeVisible();
  // Register opens the registration page (which sends a visitor to sign in first).
  await expect(page.getByRole("link", { name: "S’inscrire" })).toHaveAttribute(
    "href",
    `${MAIN}/inscription`,
  );
  await context.close();
});

test("the page is complete without JavaScript", async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto(MAIN);
  await expect(heading(page)).toHaveText(F.main.title);
  await expect(page.getByText(F.main.programme[1])).toBeVisible();
  // Sharing is one link near the title; it opens the sheet without JavaScript too.
  await page.getByRole("link", { name: "Partager", exact: true }).click();
  await expect(page.getByRole("link", { name: "WhatsApp" })).toHaveAttribute(
    "href",
    /^https:\/\/wa\.me\/\?text=/,
  );
  await context.close();
});

test("the .ics download holds one entry per day in UTC", async ({ page }) => {
  await page.goto(MAIN);
  await page.getByText("Agenda", { exact: true }).first().click();
  const downloading = page.waitForEvent("download");
  await page.getByRole("link", { name: "Fichier agenda (.ics)" }).first().click();
  const download = await downloading;
  const path = await download.path();
  const ics = await readFile(path, "utf8");
  expect(ics).toMatch(/^BEGIN:VCALENDAR\r\n/);
  expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(2);
  // Nouakchott is UTC+0: 09:00 local is 09:00Z on the first day.
  expect(ics).toMatch(/DTSTART:\d{8}T090000Z/);
  expect(ics.replace(/\r\n /g, "")).toContain(`SUMMARY:${F.main.title}`);
  const google = page.getByRole("link", { name: "Google Agenda" }).first();
  await expect(google).toHaveAttribute("href", /^https:\/\/calendar\.google\.com\//);
});

test("without the Web Share API, sharing offers a WhatsApp link with the event URL", async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, "share", { value: undefined, configurable: true });
  });
  await page.goto(MAIN);
  await page.getByRole("link", { name: "Partager", exact: true }).click();
  const sheet = page.getByRole("dialog", { name: "Partager l’événement" });
  await expect(sheet).toBeVisible();
  const whatsapp = sheet.getByRole("link", { name: "WhatsApp" });
  const href = (await whatsapp.getAttribute("href")) ?? "";
  expect(href.startsWith("https://wa.me/?text=")).toBe(true);
  const text = new URL(href).searchParams.get("text") ?? "";
  expect(text).toContain(F.main.title);
  expect(text).toContain(`${MAIN}?utm_source=whatsapp`);
  await expect(sheet.getByRole("textbox", { name: "Copier le lien" })).toHaveValue(
    new RegExp(`${MAIN}\\?utm_source=copy$`),
  );
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();

  // Tapped before the page was interactive: the link opened it through `#share`.
  await page.goto(`${MAIN}#share`);
  await expect(sheet).toBeVisible();
  await expect(page.getByRole("heading", { name: "Partager l’événement" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
  await expect(page).toHaveURL(new RegExp(`${F.main.slug}$`));
});

test("an event added by HEC shows its source, the claim link and the external button, with a language note", async ({
  page,
}) => {
  await page.goto(`/ar/events/${F.seeded.slug}`);
  await expect(heading(page)).toHaveText(F.seeded.title);
  await expect(page.getByText("هذه الصفحة متوفرة باللغة الفرنسية فقط")).toBeVisible();
  await expect(page.getByText(F.seeded.source, { exact: false }).first()).toBeVisible();
  await expect(page.getByRole("link", { name: "المطالبة بهذه الصفحة" })).toBeVisible();
  await expect(page.getByRole("link", { name: "المتابعة على موقع المنظِّم" })).toHaveAttribute(
    "href",
    F.seeded.ticketUrl,
  );
  // No organizer, so no organizer website link (the button above is the ticket link).
  await expect(page.getByRole("link", { name: "موقع المنظِّم", exact: true })).toHaveCount(0);
});

test("on a desktop screen the page follows the design's two columns", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(MAIN);
  await expect(heading(page)).toHaveText(F.main.title);
  // The event sits under Events in the top bar.
  await expect(
    page
      .getByRole("navigation", { name: fr.navigation.mainLabel })
      .getByRole("link", { name: fr.navigation.events }),
  ).toHaveAttribute("aria-current", "true");
  const side = page.getByRole("complementary");
  await expect(side.getByRole("link", { name: fr.eventPage.cta.register })).toBeVisible();
  // Registering gives a card, in the account and by email.
  await expect(side.getByText(fr.eventPage.cardNote)).toBeVisible();
  await expectNoAccessibilityViolations(page);

  // An event added by HEC: its source and the claim offer move to the side column.
  await page.goto(`/fr/evenements/${F.seeded.slug}`);
  await expect(side.getByText(F.seeded.source, { exact: false })).toBeVisible();
  await expect(side.getByRole("link", { name: fr.eventPage.claim.link })).toBeVisible();
  await expect(page.getByRole("link", { name: fr.eventPage.claim.link })).toHaveCount(1);
  // The ticket button is external: no card to announce.
  await expect(page.getByText(fr.eventPage.cardNote)).toBeHidden();
  await expectNoAccessibilityViolations(page);
});

test("cancelled events stay visible and say so; past events point to the organizer", async ({
  page,
}) => {
  await page.goto(`/fr/evenements/${F.cancelled.slug}`);
  await expect(heading(page)).toHaveText(F.cancelled.title);
  await expect(
    page.getByText("Cet événement n’aura pas lieu.", { exact: false }).first(),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "S’inscrire" })).toHaveCount(0);
  // It leads to other events instead of ending the visit.
  await expect(page.getByRole("heading", { name: "Événements similaires" })).toBeVisible();
  await page.getByRole("link", { name: "Voir des événements similaires" }).click();
  await expect(page).toHaveURL(/#similar-events$/);

  await page.goto(`/fr/evenements/${F.past.slug}`);
  await expect(page.getByText("Cet événement est terminé")).toBeVisible();
  await page
    .getByRole("link", { name: `Voir les prochains événements de ${F.organizer.name}` })
    .first()
    .click();
  await expect(page).toHaveURL(new RegExp(`/fr/organisateurs/${F.organizer.slug}$`));
  await expect(heading(page)).toHaveText(F.organizer.name);
  const upcoming = page.getByRole("region", { name: "À venir" });
  await expect(upcoming.getByText(F.main.title)).toBeVisible();
  await expect(upcoming.getByText(F.cancelled.title)).toBeVisible();
  await expect(upcoming.getByText("Annulé", { exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "Passés" }).getByText(F.past.title)).toBeVisible();
  await expect(page.getByRole("link", { name: "Site web" })).toHaveAttribute(
    "href",
    F.organizer.website,
  );
});

test("on a desktop screen the organizer page is one ink profile tile", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(`/fr/organisateurs/${F.organizer.slug}`);
  const name = heading(page);
  const website = page.getByRole("link", { name: "Site web" });
  await expect(name).toHaveText(F.organizer.name);
  await expect(website).toBeVisible();
  // Name and buttons share one row of the tile; a cancelled event stays marked.
  const [nameBox, websiteBox] = await Promise.all([name.boundingBox(), website.boundingBox()]);
  expect(nameBox && websiteBox && websiteBox.x > nameBox.x + nameBox.width).toBe(true);
  expect(nameBox && websiteBox && Math.abs(websiteBox.y - nameBox.y) < 80).toBe(true);
  await expect(
    page.getByRole("region", { name: "À venir" }).getByText("Annulé", { exact: true }),
  ).toBeVisible();
  await expectNoAccessibilityViolations(page);
});

test("unknown and unpublished events show the not-found page and are never indexed", async ({
  page,
}) => {
  // With Cache Components the shell is sent before the request-time check, so the
  // status stays 200 ("soft 404"); the page is the 404 page and carries noindex.
  for (const url of [
    `/fr/evenements/${F.draft.slug}`,
    "/fr/evenements/evenement-inexistant",
    "/fr/organisateurs/organisateur-inexistant",
  ]) {
    await page.goto(url);
    await expect(page.getByRole("heading", { name: "Cette page n’existe pas" })).toBeVisible();
    await expect(page.locator('meta[name="robots"][content*="noindex"]')).toHaveCount(1);
    await expect(page.getByText("Brouillon")).toHaveCount(0);
  }
});

test("a repeat view is served from cache, without a database query", async ({ page }) => {
  const url = `/en/events/${F.main.slug}`;
  await page.goto(url);
  await expect(heading(page)).toHaveText(F.main.title);
  const pool = new Pool({ connectionString: getTestDatabaseUrl(), max: 1 });
  const db = drizzle(pool);
  // Adds an English title, which only English pages prefer. An uncached English page
  // would show it; French and Arabic journeys running in parallel never read it.
  try {
    const [main] = await db
      .select({ eventId: eventTranslations.eventId })
      .from(eventTranslations)
      .where(eq(eventTranslations.title, F.main.cacheProbe));
    if (!main) throw new Error("Cache probe event missing");
    await db
      .insert(eventTranslations)
      .values({ eventId: main.eventId, locale: "en", title: "Title changed in the database" });
    await page.reload();
    await expect(heading(page)).toHaveText(F.main.title);
  } finally {
    await db
      .delete(eventTranslations)
      .where(eq(eventTranslations.title, "Title changed in the database"));
    await pool.end();
  }
});

for (const { locale, path, organizerPath } of [
  { locale: "fr", path: MAIN, organizerPath: `/fr/organisateurs/${F.organizer.slug}` },
  {
    locale: "ar",
    path: `/ar/events/${F.main.slug}`,
    organizerPath: `/ar/organizers/${F.organizer.slug}`,
  },
] as const)
  test(`event and organizer pages are accessible in ${locale} at 360px without horizontal overflow`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    for (const [name, url] of [
      ["event", path],
      ["organizer", organizerPath],
    ] as const) {
      await page.goto(url);
      await expect(heading(page)).toBeVisible();
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      ).toBe(true);
      await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished)));
      await page.screenshot({
        path: `test-results/event-page-${name}-${locale}.png`,
        fullPage: true,
      });
      await expectNoAccessibilityViolations(page);
    }
    if (locale === "ar") await expect(heading(page)).toHaveText(F.organizer.name);
  });
