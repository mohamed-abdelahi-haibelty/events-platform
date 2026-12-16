import { expect, type Page } from "@playwright/test";
import { test } from "./helpers/security-fixture";

import ar from "../../src/messages/ar.json";
import fr from "../../src/messages/fr.json";
import { authenticate } from "./helpers/auth";
import { BASE_UI_FOCUS_GUARDS, expectNoAccessibilityViolations } from "./helpers/axe";
import { seedOrganizer, seedSubmittedEvent } from "./helpers/organizer";
import { waitForWorker } from "./helpers/pwa";
import {
  adoptEvent,
  clickShownNotification,
  deliverPush,
  disableQuietHours,
  emulateIphoneTab,
  fakePushService,
  readCapturedPush,
  readPreference,
  readPromptDismissals,
  readSubscriptions,
  shownNotifications,
} from "./helpers/push";
import { completeProfile, readRegistrations, seedRegistrationEvent } from "./helpers/registrations";

// Local fixtures, and push is delivered to the service worker: let it run here.
test.skip(Boolean(process.env.BASE_URL), "Local fixture journeys");
test.use({
  serviceWorkers: "allow",
  // Chromium's full build: its headless shell refuses the notification permission.
  channel: [
    async ({ browserName }, use) => use(browserName === "chromium" ? "chromium" : undefined),
    { scope: "worker" },
  ],
});

const sheet = (page: Page) => page.getByTestId("push-offer");

async function registerFor(page: Page, slug: string) {
  await page.goto(`/fr/evenements/${slug}`);
  await waitForWorker(page);
  await page.getByRole("link", { name: "S’inscrire" }).click();
  await page.locator("[data-consent]").getByRole("checkbox").click();
  await page.getByRole("button", { name: "S’inscrire" }).click();
  // Text, not role: the notification sheet may already cover (and make inert) the page.
  await expect(page.getByText("C’est fait !", { exact: true })).toBeVisible();
}

test.describe("web push in Chromium", () => {
  test.skip(({ browserName }) => browserName !== "chromium", "Web push is tested in Chromium");
  test.beforeEach(async ({ context }) => {
    await context.grantPermissions(["notifications"]);
    await fakePushService(context);
  });

  test("register → sheet → Activer → saved → a venue change is pushed and listed", async ({
    page,
    context,
    browser,
  }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    const event = await seedRegistrationEvent({ title: "Soirée push" });
    const email = await authenticate(page);
    await completeProfile(email);
    await registerFor(page, event.slug);

    // Our sheet first; the browser is only asked from "Activer".
    await expect(
      sheet(page).getByRole("heading", { name: fr.notifications.sheet.title }),
    ).toBeVisible();
    await expectNoAccessibilityViolations(page);
    await sheet(page).getByRole("button", { name: fr.notifications.sheet.enable }).click();
    await expect(page.getByText(fr.notifications.sheet.enabled)).toBeVisible();
    await expect.poll(async () => (await readSubscriptions(email)).length).toBe(1);
    const [device] = await readSubscriptions(email);
    if (!device) throw new Error("No subscription saved");
    await disableQuietHours(email);

    // The organizer moves the event to another venue.
    const organizerContext = await browser.newContext();
    const organizer = await organizerContext.newPage();
    const organizerEmail = await authenticate(organizer);
    await completeProfile(organizerEmail);
    await adoptEvent(organizerEmail, event.id);
    await organizer.goto(`/fr/organizer/events/${event.id}?step=schedule`);
    await organizer.locator('input[name="venueName"]').fill("Salle des fêtes");
    await organizer.getByRole("button", { name: fr.eventEditor.saveChanges }).click();
    await organizer.getByRole("button", { name: fr.eventEditor.confirmChange.confirm }).click();
    await expect.poll(() => readCapturedPush(device.endpoint), { timeout: 20_000 }).not.toBeNull();
    await organizerContext.close();

    const payload = await readCapturedPush(device.endpoint);
    expect(payload).toMatchObject({
      body: "Nouveau lieu : Salle des fêtes.",
      tag: `event-${event.id}`,
      url: `/fr/evenements/${event.slug}`,
    });
    expect(String(payload?.title)).toMatch(/^Changement : Soirée push/);

    // The service worker shows it, with the event's tag and page.
    // DevTools delivery is occasionally dropped while the worker wakes: deliver again
    // until it shows (the same tag replaces the previous one, as on a device).
    await expect
      .poll(
        async () => {
          await deliverPush(context, page, JSON.stringify(payload));
          await page.waitForTimeout(500);
          return (await shownNotifications(context)).map((entry) => entry.tag);
        },
        { timeout: 20_000 },
      )
      .toContain(`event-${event.id}`);
    const [shown] = await shownNotifications(context);
    expect(shown?.url).toMatch(new RegExp(`/fr/evenements/${event.slug}$`));

    // The same notification is in the list behind the bell, and opens the event page.
    await page.goto("/fr/notifications");
    const item = page.getByTestId("notification-item").filter({ hasText: "Salle des fêtes" });
    await expect(item).toBeVisible();
    await item.click();
    await expect(page).toHaveURL(new RegExp(`/fr/evenements/${event.slug}$`));

    // A category can be turned off, and the device removed, at any time.
    await page.goto("/fr/profil/notifications");
    await expect(page.getByText(fr.notifications.settings.deviceOn)).toBeVisible();
    await page
      .getByRole("switch", { name: new RegExp(fr.notifications.settings.eventDay) })
      .click();
    await page.getByRole("button", { name: fr.notifications.settings.save }).click();
    await expect(page.getByText(fr.notifications.settings.saved)).toBeVisible();
    await expect.poll(() => readPreference(email)).toEqual({ eventDay: false });
    await page.getByRole("button", { name: `Retirer ${device.label}` }).click();
    await expect(page.getByText(fr.notifications.settings.removed)).toBeVisible();
    await expect.poll(async () => (await readSubscriptions(email)).length).toBe(0);
  });

  test("'Pas maintenant' and a refusal leave registration and the card unchanged", async ({
    page,
  }) => {
    const event = await seedRegistrationEvent({ title: "Soirée sans push" });
    const email = await authenticate(page);
    await completeProfile(email);
    await registerFor(page, event.slug);
    await sheet(page).getByRole("button", { name: fr.notifications.sheet.notNow }).click();
    await expect(sheet(page)).toBeHidden();
    await expect.poll(() => readPromptDismissals(email)).toBe(1);
    expect(await readRegistrations(email, event.id)).toHaveLength(1);
    await page.getByRole("link", { name: fr.registration.success.card }).click();
    await expect(page).toHaveURL(/\/fr\/carte\//);

    // The browser refuses (the person blocked notifications): everything still works.
    const other = await seedRegistrationEvent({ title: "Soirée refus" });
    await page.addInitScript(() => {
      Notification.requestPermission = async () => "denied";
    });
    await page.goto("/fr/profil/notifications");
    await page.getByRole("button", { name: fr.notifications.enable, exact: true }).click();
    await sheet(page).getByRole("button", { name: fr.notifications.sheet.enable }).click();
    await expect(sheet(page).getByText(fr.notifications.sheet.declined)).toBeVisible();
    await sheet(page).getByRole("button", { name: fr.notifications.ios.understood }).click();
    expect(await readSubscriptions(email)).toHaveLength(0);
    await registerFor(page, other.slug);
    expect(await readRegistrations(email, other.id)).toHaveLength(1);
  });

  test("first publication offers push, and a returned event opens its editor from the notice", async ({
    page,
    context,
    browser,
  }, info) => {
    test.setTimeout(75_000);
    await page.setViewportSize({ width: 360, height: 800 });
    const email = await authenticate(page);
    await completeProfile(email);
    await seedOrganizer(email, "approved");
    const first = await seedSubmittedEvent(email, "Première publication");
    const second = await seedSubmittedEvent(email, "Programme à revoir");
    const adminContext = await browser.newContext({ serviceWorkers: "block" });
    const admin = await adminContext.newPage();
    const review = fr.admin.eventReview;
    const reason = "Merci de vérifier l’adresse de la salle.";
    try {
      await authenticate(admin, "admin");
      await admin.goto(`/fr/admin/moderation/${first.id}`);
      for (const label of [review.checkOrganizer, review.checkDate, review.checkVenue])
        await admin.getByRole("checkbox", { name: new RegExp(label) }).check();
      await admin.getByRole("button", { name: review.publish, exact: true }).click();
      await expect(admin.getByText(review.done)).toBeVisible();

      await page.goto(`/fr/organizer/events/${first.id}`);
      await waitForWorker(page);
      await expect(sheet(page).getByText(fr.notifications.sheet.organizerText)).toBeVisible();
      await expectNoAccessibilityViolations(page);
      await page.screenshot({ path: info.outputPath("fr-first-publication.png") });
      await sheet(page).getByRole("button", { name: fr.notifications.sheet.enable }).click();
      await expect.poll(async () => (await readSubscriptions(email)).length).toBe(1);
      const [device] = await readSubscriptions(email);
      if (!device) throw new Error("No subscription saved");
      await disableQuietHours(email);

      await admin.goto(`/fr/admin/moderation/${second.id}`);
      // Returning is confirmed in a second step, with the reason.
      await admin.getByRole("button", { name: review.return }).click();
      await admin.getByLabel(review.decisionReason).fill(reason);
      await admin.getByRole("button", { name: review.return }).click();
      await expect(admin.getByText(review.noDecision)).toBeVisible();
      const url = `/fr/organizer/events/${second.id}`;
      await expect
        .poll(async () => (await readCapturedPush(device.endpoint))?.url, {
          timeout: 20_000,
        })
        .toBe(url);
      const payload = await readCapturedPush(device.endpoint);
      expect(payload).toMatchObject({
        title: fr.push.decisions.eventReturned.title,
        tag: `event-${second.id}`,
        url,
      });
      expect(payload?.body).not.toContain(reason);
      await expect
        .poll(
          async () => {
            await deliverPush(context, page, JSON.stringify(payload));
            return (await shownNotifications(context)).find(
              (entry) => entry.tag === `event-${second.id}`,
            )?.url;
          },
          { timeout: 20_000 },
        )
        .toBe(new URL(url, page.url()).href);

      await clickShownNotification(context, `event-${second.id}`);
      await expect(page).toHaveURL(new RegExp(url + "$"));
      await expect(page.getByText(reason)).toBeVisible();

      await page.goto("/fr/notifications");
      await page.getByTestId("notification-item").filter({ hasText: "Programme à revoir" }).click();
      await expect(page).toHaveURL(new RegExp(url + "$"));
      await expect(page.getByText(reason)).toBeVisible();
    } finally {
      await adminContext.close();
    }
  });

  test("the sheet reads right to left in Arabic at 360 px", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await authenticate(page, "user", "ar");
    await page.goto("/ar/profile/notifications");
    await waitForWorker(page);
    await page.getByRole("button", { name: ar.notifications.enable, exact: true }).click();
    await expect(
      sheet(page).getByRole("heading", { name: ar.notifications.sheet.title }),
    ).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    await expectNoAccessibilityViolations(page);
  });
});

test("an iPhone shows the installation prerequisite when notifications are requested", async ({
  page,
  browserName,
}) => {
  test.skip(browserName !== "webkit", "WebKit's iPhone emulation: a tab without web push");
  await emulateIphoneTab(page);
  await completeProfile(await authenticate(page));
  await page.goto("/fr/profil/notifications");
  await page
    .getByTestId("device-status")
    .getByRole("button", { name: fr.notifications.enable })
    .click();
  await expect(
    sheet(page).getByRole("heading", { name: fr.notifications.ios.title }),
  ).toBeVisible();
  await expect(sheet(page).getByText(fr.notifications.ios.step2)).toBeVisible();
  await expectNoAccessibilityViolations(page, { exclude: BASE_UI_FOCUS_GUARDS });
  await sheet(page).getByRole("button", { name: fr.notifications.ios.understood }).click();
  await expect(sheet(page)).toBeHidden();
});

for (const [locale, messages, settingsPath] of [
  ["fr", fr, "/fr/profil/notifications"],
  ["ar", ar, "/ar/profile/notifications"],
] as const) {
  test(`notification list and settings in ${locale} at 360 px`, async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await authenticate(page, "user", locale);
    await page.goto(`/${locale}/notifications`);
    await expect(
      page.getByRole("heading", { level: 1, name: messages.notifications.title }),
    ).toBeVisible();
    await expect(page.getByText(messages.notifications.empty)).toBeVisible();
    await expect(page.getByText(messages.notifications.retention)).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      360,
    );
    await expectNoAccessibilityViolations(page);

    await page.goto(settingsPath);
    await expect(page.getByText(messages.notifications.settings.eventDay)).toBeVisible();
    await expect(page.getByRole("switch")).toHaveCount(4);
    // Defaults: event day, changes and card on; "for you" off.
    await expect(page.getByRole("switch").nth(3)).not.toBeChecked();
    await expect(page.getByRole("switch").nth(0)).toBeChecked();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      360,
    );
    await expectNoAccessibilityViolations(page);
  });
}

for (const [locale, messages, path] of [
  ["fr", fr, "/fr/profil/notifications"],
  ["ar", ar, "/ar/profile/notifications"],
] as const) {
  test(`organizer and admin switches in ${locale} at 360 px`, async ({ page }, info) => {
    await page.setViewportSize({ width: 360, height: 800 });
    const email = await authenticate(page, "admin", locale);
    await seedOrganizer(email, "approved");
    await page.goto(path);
    const settings = messages.notifications.settings;
    const names = [
      settings.orgAccountEvents,
      settings.orgCapacity,
      settings.orgActions,
      settings.eventDayScanner,
      settings.adminQueue,
    ];
    await expect(page.getByRole("switch")).toHaveCount(10);
    await expect(page.getByRole("switch", { name: new RegExp(settings.scanInvite) })).toHaveCount(
      0,
    );
    await expect(
      page.getByRole("switch", { name: new RegExp(settings.orgDailyRegistrations) }),
    ).not.toBeChecked();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      360,
    );
    await expectNoAccessibilityViolations(page);
    await page.screenshot({
      path: info.outputPath(`${locale}-operations-settings.png`),
      fullPage: true,
    });

    for (const name of names) {
      const control = page.getByRole("switch", { name: new RegExp(name) });
      await expect(control).toBeChecked();
      await control.click();
    }
    await page.getByRole("button", { name: settings.save }).click();
    await expect(page.getByText(settings.saved)).toBeVisible();
    await page.reload();
    for (const name of names)
      await expect(page.getByRole("switch", { name: new RegExp(name) })).not.toBeChecked();
  });
}
