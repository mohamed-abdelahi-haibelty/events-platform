import { expect } from "@playwright/test";
import { test } from "./helpers/security-fixture";

import { authenticate } from "./helpers/auth";
import { expectNoAccessibilityViolations } from "./helpers/axe";
import { completeProfile, seedOrganizer, seedSubmittedEvent } from "./helpers/organizer";
import { giveEventTo } from "./helpers/registrants";
import { insertRegistration, seedRegistrationEvent } from "./helpers/registrations";
import fr from "../../src/messages/fr.json";

test.use({ viewport: { width: 1440, height: 900 } });

const o = fr.eventOverview;
const list = fr.organizerEvents;

test("a draft opens on what is left to do, and is sent from there", async ({ page }) => {
  const email = await authenticate(page);
  await completeProfile(email);
  await seedOrganizer(email, "approved");
  await seedSubmittedEvent(email, "Atelier de calligraphie", "draft");

  // With only a draft, the list opens on the drafts tab and hides the empty ones.
  await page.goto("/fr/organizer/events");
  const tabs = page.getByRole("navigation", { name: list.tabs });
  await expect(tabs.getByRole("link")).toHaveText([`${list.views.drafts} · 1`]);
  await expect(tabs.getByRole("link")).toHaveAttribute("aria-current", "page");

  await page.getByRole("link", { name: /Atelier de calligraphie/ }).click();
  await expect(page).toHaveURL(/\/fr\/organizer\/events\/[^/]+\/overview$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Atelier de calligraphie");
  const checklist = page.getByRole("region", { name: o.draft.checklist });
  await expect(checklist).toContainText("3 sur 3 étapes obligatoires");
  await expect(
    checklist.getByRole("link", { name: new RegExp(fr.eventEditor.steps.basics) }),
  ).toContainText(o.draft.state.done);
  // Before publication the event has nothing else to manage but its paid options, which
  // the sidebar offers with a pill so they can be asked for ahead of time.
  const eventNav = page.getByRole("navigation", { name: "Gérer Atelier de calligraphie" });
  await expect(eventNav.getByRole("link")).toHaveText([
    fr.organizerSidebar.overview,
    fr.organizerSidebar.edit,
    `${fr.organizerSidebar.options} ${fr.organizerSidebar.optionsPill.available}`,
  ]);
  await expectNoAccessibilityViolations(page);

  await checklist.getByRole("button", { name: fr.eventEditor.submit }).click();
  await expect(page.getByText(fr.eventEditor.banner.submitted)).toBeVisible();
});

test("on its day a published event leads with check-in; registrants show their range", async ({
  page,
}) => {
  const event = await seedRegistrationEvent({ title: "Tournoi d'échecs", startsInDays: 0 });
  await insertRegistration(event.id, { first: "Sara", last: "Harbi", phone: "+22236001234" });
  await insertRegistration(event.id, { first: "Omar", last: "Ba" });
  const email = await authenticate(page);
  await completeProfile(email);
  await giveEventTo(event.id, email);

  await page.goto("/fr/organizer/events");
  await expect(
    page.getByRole("navigation", { name: list.tabs }).getByRole("link", { name: /^À venir/ }),
  ).toHaveAttribute("aria-current", "page");
  await page.getByRole("link", { name: /Tournoi d'échecs/ }).click();

  const next = page.locator("[data-next-step]");
  await expect(next).toHaveAttribute("data-next-step", "check-in");
  await expect(next).toContainText(o.next.checkIn);
  await expect(page.getByRole("region", { name: o.subtitle })).toContainText(o.stats.places);
  await expectNoAccessibilityViolations(page);

  await next.click();
  await expect(page).toHaveURL(/\/check-in$/);
  // Wait for the check-in page itself, so the next navigation does not race its load.
  await expect(page.getByRole("heading", { level: 1, name: fr.checkIn.title })).toBeVisible();

  await page.goto(`/fr/organizer/events/${event.id}/registrants`);
  await expect(page.getByText("1–2 sur 2")).toBeVisible();
  // On its day the list leads with attendance and check-in.
  await expect(page.getByRole("link", { name: fr.registrants.openCheckIn })).toBeVisible();
  await expect(
    page.getByText(fr.registrants.summary.present, { exact: true }).first(),
  ).toBeVisible();
  // The statuses are explained one tap away.
  await page.getByRole("button", { name: fr.registrants.legendButton }).click();
  await expect(page.getByText(fr.registrants.legend)).toBeVisible();
  await page.keyboard.press("Escape");
  // A registrant's sheet: reach them, or check them in at the entrance.
  await page
    .getByRole("button", { name: /^Sara Harbi/ })
    .first()
    .click();
  const sheet = page.getByRole("dialog", { name: "Sara Harbi" });
  await expect(sheet.getByRole("link", { name: fr.registrants.detail.call })).toHaveAttribute(
    "href",
    "tel:+22236001234",
  );
  await expect(sheet.getByRole("link", { name: fr.registrants.detail.whatsapp })).toHaveAttribute(
    "href",
    "https://wa.me/22236001234",
  );
  await expect(sheet.getByRole("link", { name: fr.registrants.detail.checkIn })).toHaveAttribute(
    "href",
    /\/check-in\?q=%2B22236001234$/,
  );
  await sheet.getByRole("button", { name: fr.registrants.detail.close }).click();
  // The essential columns only, the others one click away.
  await expect(
    page.getByRole("columnheader", { name: fr.registrants.columns.checkIn }),
  ).toBeVisible();
  await expect(page.getByRole("columnheader", { name: fr.registrants.columns.source })).toHaveCount(
    0,
  );
});
