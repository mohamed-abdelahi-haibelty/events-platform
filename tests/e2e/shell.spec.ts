import { expect } from "@playwright/test";
import { test } from "./helpers/security-fixture";

import { authenticate } from "./helpers/auth";
import { completeProfile, seedOrganizer, seedSubmittedEvent } from "./helpers/organizer";
import { PRIVACY_POLICY_VERSION } from "../../src/lib/config";
import fr from "../../src/messages/fr.json";
import ar from "../../src/messages/ar.json";
import { expectNoAccessibilityViolations } from "./helpers/axe";

/** One page per area, as the address bar shows it in each language. */
const AREA_PAGES = {
  fr: ["/fr", "/fr/confidentialite", "/fr/inscriptions", "/fr/organizer", "/fr/admin", "/fr/scan"],
  ar: ["/ar", "/ar/privacy", "/ar/registrations", "/ar/organizer", "/ar/admin", "/ar/scan"],
} as const;

test.beforeEach(async ({ page }) => {
  // Entrance animations would otherwise be caught mid-fade by the contrast check.
  await page.emulateMedia({ reducedMotion: "reduce" });
});

for (const [locale, paths] of Object.entries(AREA_PAGES)) {
  for (const path of paths) {
    test(`${path} has one main landmark, one h1 and no accessibility violations`, async ({
      page,
    }) => {
      if (/registrations|inscriptions|organizer|admin|scan/.test(path))
        await authenticate(page, path.includes("admin") ? "admin" : "user");
      const response = await page.goto(path);
      expect(response?.status()).toBe(200);
      await expect(page.locator("html")).toHaveAttribute("dir", locale === "ar" ? "rtl" : "ltr");
      await expect(page.getByRole("main")).toHaveCount(1);
      await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
      const credit = page.getByRole("link", { name: /M\. Abdellahi Haibelty/ });
      if (/organizer|admin|scan/.test(path)) {
        await expect(credit).toHaveCount(0);
      } else {
        await expect(credit).toHaveCount(process.env.NEXT_PUBLIC_DEVELOPER_URL ? 1 : 0);
      }
      await expectNoAccessibilityViolations(page);
    });
  }
}

test("the skip link is the first stop of the keyboard and moves focus to the content", async ({
  page,
  browserName,
}) => {
  await authenticate(page);
  await page.goto("/fr/inscriptions");
  // Safari moves between links with Option+Tab; Tab alone only visits form controls.
  await page.keyboard.press(browserName === "webkit" ? "Alt+Tab" : "Tab");
  const skipLink = page.getByRole("link", { name: "Aller au contenu" });
  await expect(skipLink).toBeFocused();
  await expect(skipLink).toBeVisible();

  await page.keyboard.press("Enter");
  await expect(page.getByRole("main")).toBeFocused();
});

test("the bottom bar marks the current page and navigates by keyboard, in Arabic", async ({
  page,
}) => {
  await authenticate(page);
  await page.goto("/ar/registrations");
  const bar = page.getByRole("navigation", { name: "التنقل الرئيسي" });
  await expect(bar.getByRole("link", { name: "تسجيلاتي" })).toHaveAttribute("aria-current", "page");

  await bar.getByRole("link", { name: "حسابي" }).focus();
  await page.keyboard.press("Enter");

  await expect(page).toHaveURL(/\/ar\/profile$/);
  await expect(bar.getByRole("link", { name: "حسابي" })).toHaveAttribute("aria-current", "page");
  await expect(bar.getByRole("link", { name: "تسجيلاتي" })).not.toHaveAttribute("aria-current");
});

test("an approved organizer has the same bar on every page: Accueil, Mes événements, Créer, Compte", async ({
  page,
}) => {
  // Only an approved organizer gets the workspace (anyone else sees their application status).
  await seedOrganizer(await authenticate(page), "approved");
  await page.goto("/fr/organizer");
  // The organizer's home is their events.
  await expect(page).toHaveURL(/\/fr\/organizer\/events$/);
  const bar = page.getByRole("navigation", { name: "Navigation principale" });
  const items = ["Accueil", "Mes événements", "Créer", "Compte"];
  await expect(bar.getByRole("link")).toHaveText(items);
  await expect(bar.getByRole("link", { name: "Mes événements" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  for (const [path, current] of [
    ["/fr/profil/interets", "Compte"],
    ["/fr", "Accueil"],
    // The workspace's own pages stay under "Mes événements".
    ["/fr/organizer/settings", "Mes événements"],
  ] as const) {
    await page.goto(path);
    await expect(bar.getByRole("link")).toHaveText(items);
    await expect(bar.getByRole("link", { name: current })).toHaveAttribute(
      "aria-current",
      /page|true/,
    );
  }
  // Their own registrations stay one tap away, in the settings tabs.
  await page.goto("/fr/profil");
  await page
    .getByRole("navigation", { name: "Paramètres du compte" })
    .getByRole("link", { name: "Mes inscriptions" })
    .click();
  await expect(page).toHaveURL(/\/fr\/inscriptions$/);
});

test("on a phone the bottom bar is the only navigation of the account pages", async ({ page }) => {
  await authenticate(page);
  await page.goto("/fr/inscriptions");
  const nav = page.getByRole("navigation", { name: "Navigation principale" });
  await expect(nav).toHaveCount(1);
  await expect(nav.getByRole("link", { name: "Inscriptions" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Mon compte" })).toHaveCount(0);
});

test("signed-out visitors are redirected to sign-in", async ({ page }) => {
  await page.goto("/fr/profil");
  await expect(page).toHaveURL(/\/fr\/connexion\?next=/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Connexion");
});

test("the header menu reaches the information pages; the privacy policy shows its version", async ({
  page,
}) => {
  await page.goto("/fr");
  await page.getByRole("button", { name: "Menu", exact: true }).click();
  await page
    .getByRole("navigation", { name: "Informations" })
    .getByRole("link", { name: "Confidentialité" })
    .click();

  await expect(page).toHaveURL(/\/fr\/confidentialite$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Politique de confidentialité");
  await expect(page.getByText(`Version ${PRIVACY_POLICY_VERSION}`)).toBeVisible();
});

test.describe("on a desktop screen", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test("the top bar replaces the bottom bar and holds the language switcher", async ({ page }) => {
    await authenticate(page);
    await page.goto("/fr/inscriptions");
    const nav = page.getByRole("navigation", { name: "Navigation principale" });
    // Only the top bar's navigation is rendered: the bottom bar is hidden from `lg`.
    await expect(nav).toHaveCount(1);
    await expect(nav.getByRole("link")).toHaveText(["Événements", "Pour vous", "Organisateurs"]);
    await expect(page.getByRole("navigation", { name: "Langue" })).toBeVisible();
  });

  test("signed out, the top bar offers sign-in", async ({ page }) => {
    await page.goto("/fr/a-propos");
    await page.getByRole("link", { name: "Se connecter" }).click();
    await expect(page).toHaveURL(/\/fr\/connexion/);
  });

  for (const start of ["/fr", "/fr/a-propos", "/fr/profil/interets"]) {
    test(`a signed-in participant opens the account menu from ${start} and reaches Mes inscriptions`, async ({
      page,
    }) => {
      await completeProfile(await authenticate(page));
      await page.goto(start);
      const button = page.getByRole("banner").getByRole("button", { name: "Sara (mon compte)" });
      await button.click();
      const menu = page.getByRole("banner").getByRole("list").filter({ hasText: "Se déconnecter" });
      await expect(menu.getByRole("link")).toHaveText(["Mes inscriptions", "Paramètres"]);
      await menu.getByRole("link", { name: "Mes inscriptions" }).click();
      await expect(page).toHaveURL(/\/fr\/inscriptions$/);
      await expect(page.getByRole("heading", { level: 1, name: "Mes inscriptions" })).toBeVisible();
      // The menu closes on navigation.
      await expect(menu.getByRole("link", { name: "Paramètres" })).toBeHidden();
    });
  }

  test("the account menu closes with Escape and signs out", async ({ page }) => {
    await completeProfile(await authenticate(page));
    await page.goto("/fr/inscriptions");
    const button = page.getByRole("banner").getByRole("button", { name: "Sara (mon compte)" });
    const signOut = page.getByRole("banner").getByRole("button", { name: "Se déconnecter" });
    await button.click();
    await expect(signOut).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(signOut).toBeHidden();
    await expect(button).toBeFocused();
    await button.click();
    await signOut.click();
    await expect(page).toHaveURL(/\/fr\/connexion/);
    await page.goto("/fr/inscriptions");
    await expect(page).toHaveURL(/\/fr\/connexion\?next=/);
  });

  test("an approved organizer's account menu starts with their events", async ({ page }) => {
    const email = await authenticate(page);
    await completeProfile(email);
    await seedOrganizer(email, "approved");
    await page.goto("/fr");
    await page.getByRole("banner").getByRole("button", { name: "Sara (mon compte)" }).click();
    const menu = page.getByRole("banner").getByRole("list").filter({ hasText: "Se déconnecter" });
    await expect(menu.getByRole("link")).toHaveText([
      "Mes événements",
      "Créer un événement",
      "Mes inscriptions",
      "Paramètres",
    ]);
    await menu.getByRole("link", { name: "Créer un événement" }).click();
    await expect(page).toHaveURL(/\/fr\/organizer\/events\/new$/);
  });

  test("the account sidebar holds registrations and settings; settings sections are tabs", async ({
    page,
  }) => {
    await authenticate(page);
    await page.goto("/fr/inscriptions");
    const sidebar = page.getByRole("navigation", { name: "Mon compte" });
    await expect(sidebar.getByRole("link")).toHaveText(["Mes inscriptions", "Paramètres"]);
    await expect(sidebar.getByRole("link", { name: "Mes inscriptions" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    await sidebar.getByRole("link", { name: "Paramètres" }).click();
    await expect(page).toHaveURL(/\/fr\/profil$/);
    const tabs = page.getByRole("navigation", { name: "Paramètres du compte" });
    // The organizer request is a page of its own, never a settings tab.
    await expect(tabs.getByRole("link", { name: "Organisateur" })).toHaveCount(0);
    for (const [name, url] of [
      ["Centres d’intérêt", /\/fr\/profil\/interets$/],
      ["Notifications", /\/fr\/profil\/notifications$/],
      ["Préférences", /\/fr\/profil\/preferences$/],
      ["Mes données", /\/fr\/profil\/donnees$/],
    ] as const) {
      await tabs.getByRole("link", { name, exact: true }).click();
      await expect(page).toHaveURL(url);
      await expect(tabs.getByRole("link", { name, exact: true })).toHaveAttribute(
        "aria-current",
        "page",
      );
      // Every section is part of "Paramètres".
      await expect(sidebar.getByRole("link", { name: "Paramètres" })).toHaveAttribute(
        "aria-current",
        "true",
      );
    }
  });

  test("the organizer sidebar leads with creation and follows the event being managed", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const email = await authenticate(page);
    await completeProfile(email);
    await seedOrganizer(email, "approved", { name: "Sidebar Club" });
    const event = await seedSubmittedEvent(email, "Sidebar Night");
    await page.goto("/fr/organizer/events");
    const sidebar = page.getByRole("navigation", { name: fr.navigation.organizerLabel });
    await expect(page.getByText("Organisateur · Sidebar Club")).toBeVisible();
    await expect(page.getByRole("link", { name: "Créer un événement" }).first()).toBeVisible();
    await expect(sidebar.getByRole("link")).toHaveText([
      /^Mes événements/,
      "Mes options",
      "Profil public",
      "Aide de l’agence",
    ]);
    await expect(sidebar.getByRole("link", { name: /^Mes événements/ })).toContainText("1");
    // Event pages need an event: none is listed outside one.
    await expect(page.getByRole("link", { name: "Inscrits" })).toHaveCount(0);

    await page.goto(`/fr/organizer/events/${event.id}`);
    await expect(page.getByRole("link", { name: /^Sidebar Night/ })).toBeVisible();
    const eventNav = page.getByRole("navigation", { name: "Gérer Sidebar Night" });
    // In review, not yet published: its overview, its editor (the current page) and its
    // paid options, which can be asked for before publication.
    await expect(eventNav.getByRole("link")).toHaveText([
      "Vue d’ensemble",
      "Modifier l’événement",
      /^Options/,
    ]);
    await expect(eventNav.getByRole("link", { name: "Modifier l’événement" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    await eventNav.getByRole("link", { name: "Vue d’ensemble" }).click();
    await expect(page).toHaveURL(new RegExp(`/fr/organizer/events/${event.id}/overview$`));
    await expect(eventNav.getByRole("link", { name: "Vue d’ensemble" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    await expectNoAccessibilityViolations(page);
    // The sidebar ends with the person's menu. Open, it covers part of the sidebar (as
    // any popup does): audit the menu itself, the page was audited above.
    await page.getByRole("button", { name: "Sara (mon compte)" }).click();
    await expect(page.getByRole("button", { name: "Se déconnecter" })).toBeVisible();
    await expectNoAccessibilityViolations(page, { include: "details[data-menu][open]" });

    // An option page without its option leads to the paid options, not to a 404.
    for (const page_ of ["scan-agents", "card-template"]) {
      await page.goto(`/fr/organizer/events/${event.id}/${page_}`);
      await expect(page).toHaveURL(
        new RegExp(`/fr/organizer/events/${event.id}/options\\?from=${page_}$`),
      );
    }
  });

  test("the admin sidebar counts waiting work and shows the administrator", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await seedOrganizer(await authenticate(page), "pending");
    await authenticate(page, "admin");
    await page.goto("/fr/admin");
    const sidebar = page.getByRole("navigation", { name: fr.adminSidebar.label });
    await expect(sidebar.getByRole("link", { name: fr.adminSidebar.organizers })).toContainText(
      /\d+$/,
    );
    await expect(page.getByText(fr.adminSidebar.role, { exact: true })).toBeVisible();
    await expect(sidebar.getByRole("link", { name: fr.adminSidebar.dashboard })).toHaveAttribute(
      "aria-current",
      "page",
    );
    // The account tile leads back to the site and signs out; the languages sit below it.
    await page.getByText(fr.adminSidebar.role, { exact: true }).click();
    await expect(page.getByRole("link", { name: fr.navigation.viewSite })).toHaveAttribute(
      "href",
      "/fr",
    );
    await expect(page.getByRole("button", { name: fr.auth.signOut })).toBeVisible();
    await expect(page.getByRole("navigation", { name: fr.languageSwitcher.label })).toBeVisible();
  });

  test("an administrator finds the console from the site", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await authenticate(page, "admin");
    await page.goto("/fr");
    const main = page.getByRole("navigation", { name: fr.navigation.mainLabel });
    await expect(main.getByRole("link", { name: fr.navigation.administration })).toHaveAttribute(
      "href",
      "/fr/admin",
    );
    await expect(main.getByRole("link", { name: fr.navigation.organizers })).toHaveCount(0);
    await page.getByRole("button", { name: fr.navigation.menuLabel }).click();
    await expect(
      page.locator("details[data-menu][open]").getByRole("link", {
        name: fr.navigation.administration,
      }),
    ).toHaveAttribute("href", "/fr/admin");
    await expect(
      page.locator("details[data-menu][open]").getByRole("link", {
        name: fr.navigation.publishEvent,
      }),
    ).toHaveCount(0);
  });

  for (const { path, label } of [
    { path: "/fr/a-propos", label: fr.common.appName },
    { path: "/ar/about", label: ar.common.appName },
  ]) {
    test(`the information-page logo keeps its visible name (${path})`, async ({ page }) => {
      await page.goto(path);
      await expect(
        page.getByRole("banner").getByRole("link", { name: label, exact: true }),
      ).toBeVisible();
      await expectNoAccessibilityViolations(page);
    });
  }
});

for (const { path, label } of [
  { path: "/fr/a-propos", label: fr.actions.back },
  { path: "/ar/about", label: ar.actions.back },
]) {
  test(`the information-page back icon has its mobile name (${path})`, async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto(path);
    await expect(
      page.getByRole("banner").getByRole("link", { name: label, exact: true }),
    ).toBeVisible();
    await expectNoAccessibilityViolations(page);
  });
}

test("the served HTML already marks the current page and links languages to it", async ({
  page,
}) => {
  await authenticate(page);
  // Before any JavaScript runs: a tap right after loading must not lose the page.
  const html = await (await page.request.get("/fr/inscriptions")).text();
  expect(html).toContain('href="/ar/registrations"');
  expect(html).toMatch(
    /aria-current="page"[^>]*href="\/fr\/inscriptions"|href="\/fr\/inscriptions"[^>]*aria-current="page"/,
  );
});
