import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { expect, type Page } from "@playwright/test";
import { test } from "./helpers/security-fixture";
import ar from "../../src/messages/ar.json";
import fr from "../../src/messages/fr.json";
import { authenticate } from "./helpers/auth";
import { expectNoAccessibilityViolations } from "./helpers/axe";
import { chooseDate, chooseOption, chooseTime, SEEDED_CITY } from "./helpers/fields";
import { completeProfile, seedOrganizer } from "./helpers/organizer";

const SCREENS = "/tmp/hec-authoring-screens";
const e = fr.eventEditor;

function isoDay(offsetDays: number) {
  return new Date(Date.now() + offsetDays * 86_400_000).toISOString().slice(0, 10);
}
async function noOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
}
async function shot(page: Page, name: string) {
  if (test.info().project.name === "mobile-chromium")
    await page.screenshot({ path: `${SCREENS}/${name}.png`, fullPage: true });
}
const visible = (page: Page, label: string) =>
  page.getByLabel(label, { exact: true }).filter({ visible: true });
async function setDateTime(page: Page, legend: string, date: string | null, time: string) {
  const group = page.getByRole("group", { name: legend, exact: true });
  if (date) await chooseDate(page, group.getByRole("button"), date);
  await chooseTime(page, group, time);
}
async function next(page: Page, step: keyof typeof e.steps) {
  await page.getByRole("button", { name: step === "review" ? e.toReview : e.continue }).click();
  await expect(page).toHaveURL(new RegExp(`step=${step}`));
}

test("journey: an organizer creates a multi-day event with capacity, previews it and submits it", async ({
  page,
}) => {
  test.setTimeout(180_000);
  await mkdir(SCREENS, { recursive: true });
  await page.setViewportSize({ width: 360, height: 800 });
  const email = await authenticate(page, "user", "fr");
  await completeProfile(email);
  await seedOrganizer(email, "approved");
  const title = `Forum Emploi ${randomUUID().slice(0, 6)}`;

  // Organizer → Events → Create.
  await page.goto("/fr/organizer/events");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(fr.navigation.myEvents);
  await expect(page.getByText(fr.organizerEvents.empty)).toBeVisible();
  await shot(page, "fr-list-empty");
  await page.getByRole("link", { name: fr.organizerEvents.create }).first().click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(e.newTitle);
  // The first screen asks only the name and when; no language or time zone.
  await expect(page.getByText(e.basics.contentLocale)).toHaveCount(0);
  await page.getByLabel(e.basics.title).fill(title);
  await page.getByRole("switch", { name: new RegExp(e.schedule.multiDay) }).click();
  await setDateTime(page, e.schedule.start, isoDay(30), "09:00");
  await setDateTime(page, e.schedule.end, isoDay(32), "17:30");
  await expectNoAccessibilityViolations(page);
  await noOverflow(page);
  await shot(page, "fr-new");
  await page.getByRole("button", { name: e.start }).click();

  // Step 1, with autosave: the draft is saved without a button, and resumes after a reload.
  await expect(page).toHaveURL(/\/fr\/organizer\/events\/[0-9a-f-]{36}\?step=basics/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
  await expect(page.getByRole("progressbar", { name: e.progressLabel })).toHaveAttribute(
    "aria-valuenow",
    "0",
  );
  await expect(visible(page, e.basics.title)).toHaveAttribute("placeholder", e.basics.titleExample);
  await visible(page, e.basics.summary).fill("Rencontres entre étudiants et recruteurs.");
  await visible(page, e.basics.description).fill(
    "Trois jours de stands, d'ateliers CV et d'entretiens.",
  );
  await chooseOption(page, page.getByLabel(e.basics.type), "Atelier / Formation");
  await chooseOption(page, page.getByLabel(e.basics.domain));
  await expect(page.getByRole("status").filter({ hasText: e.save.saved })).toBeVisible({
    timeout: 15_000,
  });
  await page.reload();
  await expect(visible(page, e.basics.summary)).toHaveValue(
    "Rencontres entre étudiants et recruteurs.",
  );
  await expectNoAccessibilityViolations(page);
  await noOverflow(page);
  await shot(page, "fr-basics");
  await next(page, "schedule");

  // Step 2: one entry per day of the multi-day event; the place takes a map link.
  await expect(page.getByText(/^Jour \d · /)).toHaveCount(3);
  await chooseOption(page, page.getByLabel(e.schedule.city), SEEDED_CITY);
  await page.getByLabel(e.schedule.venue, { exact: true }).fill("Palais des congrès");
  await page.getByLabel(e.schedule.dayLabel).nth(1).fill("Journée entretiens");
  await page.getByLabel(e.schedule.mapLocation).fill("https://maps.app.goo.gl/AbCdEf");
  await page.getByRole("button", { name: e.continue }).click();
  await expect(page.getByText(fr.validation.mapLocation)).toBeVisible();
  await page
    .getByLabel(e.schedule.mapLocation)
    .fill("https://www.google.com/maps/@18.0861,-15.9785,17z");
  await expectNoAccessibilityViolations(page);
  await noOverflow(page);
  await shot(page, "fr-schedule");
  await next(page, "registration");

  // Step 3: paid entry requires a capacity.
  await page.getByText(e.registration.paid, { exact: true }).click();
  await expect(page.getByRole("switch", { name: new RegExp(e.registration.limit) })).toBeDisabled();
  await page.getByRole("button", { name: e.continue }).click();
  await expect(page.getByText(fr.validation.paidCapacity)).toBeVisible();
  await expect(page).toHaveURL(/step=registration/);
  await page.getByLabel(e.registration.capacity).fill("120");
  await expectNoAccessibilityViolations(page);
  await noOverflow(page);
  await shot(page, "fr-registration");

  // Questions: the phone is shared by default, the template for a workshop comes first;
  // the MauriSup example from the student forum template, well under two minutes.
  const q = e.questions;
  const started = Date.now();
  const shared = page.getByRole("group", { name: q.profileTitle });
  await expect(shared.getByRole("checkbox", { name: q.fields.phone })).toBeChecked();
  await expect(page.getByRole("button", { name: q.presets.suggested })).toContainText(
    q.presets.workshop,
  );
  await shared.getByText(q.fields.email, { exact: true }).click();
  await expect(shared.getByRole("checkbox", { name: q.fields.email })).toBeChecked();
  await page.getByRole("button", { name: q.presets.studentForum }).click();
  const questions = page.getByRole("list", { name: q.listLabel });
  await expect(questions.getByRole("textbox", { name: q.label })).toHaveCount(3);
  await page.getByRole("button", { name: q.moveDown.replace("{index, number}", "1") }).click();
  await expect(questions.getByRole("textbox", { name: q.label }).first()).toHaveValue("Filière");
  const preview = page.getByRole("region", { name: q.preview });
  await expect(preview.getByText("Programmes qui vous intéressent")).toBeVisible();
  await expect(preview.getByRole("listitem")).toHaveText([
    q.fields.first_name,
    q.fields.last_name,
    q.fields.email,
    q.fields.phone,
    q.fields.city,
  ]);
  await expect(page.getByRole("status").filter({ hasText: e.save.saved })).toBeVisible({
    timeout: 15_000,
  });
  expect(Date.now() - started).toBeLessThan(120_000);
  await page.reload();
  await expect(questions.getByRole("textbox", { name: q.label }).first()).toHaveValue("Filière");
  await expectNoAccessibilityViolations(page);
  await noOverflow(page);
  await shot(page, "fr-questions");
  await next(page, "details");

  // Step 4 (optional): audience chips, an ordered programme and an Arabic version.
  await page.getByRole("button", { name: "Étudiants" }).click();
  await expect(page.getByLabel(e.programme.audienceText)).toHaveValue("Étudiants");
  await page.getByRole("button", { name: e.programme.add }).click();
  const item = page
    .getByRole("listitem")
    .filter({ hasText: e.programme.item.replace("{index, number}", "1") });
  await chooseTime(page, item, "09:00");
  await item.getByLabel(e.programme.title).fill("Accueil des participants");
  await page
    .getByRole("button", {
      name: e.translations.add.replace("{language}", ar.languageSwitcher.ar.name),
    })
    .click();
  const arabic = page.getByRole("form", { name: ar.languageSwitcher.ar.name });
  const arabicTitle = `ملتقى التوظيف ${title.slice(-6)}`;
  await arabic.getByLabel(e.basics.title).fill(arabicTitle);
  await expectNoAccessibilityViolations(page);
  await noOverflow(page);
  await shot(page, "fr-details");
  await next(page, "review");

  // Review: the public page as it will look, then the submission.
  await expect(page.getByText(e.review.complete)).toBeVisible();
  const publicPreview = page.getByRole("region", { name: e.review.preview });
  await expect(publicPreview.getByRole("heading", { level: 1 })).toHaveText(title);
  await expect(publicPreview.getByText("Journée entretiens")).toBeVisible();
  await expect(publicPreview.getByText("Accueil des participants")).toBeVisible();
  await expectNoAccessibilityViolations(page);
  await noOverflow(page);
  await shot(page, "fr-review");
  await page.getByRole("button", { name: e.submit }).click();
  await expect(page.getByText(e.banner.submitted)).toBeVisible();
  await expect(page.locator('main [data-status="pending"]').first()).toHaveText(
    fr.organizerEvents.status.submitted,
  );

  // The list shows it in review; Arabic at 360 px renders right to left without overflow.
  await page.goto("/fr/organizer/events?status=submitted");
  await expect(page.getByRole("link", { name: new RegExp(title) })).toContainText(
    fr.organizerEvents.status.submitted,
  );
  await shot(page, "fr-list");
  await page.goto("/ar/organizer/events");
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(ar.navigation.myEvents);
  await expectNoAccessibilityViolations(page);
  await noOverflow(page);
  await shot(page, "ar-list");
  // Arabic readers see the Arabic version added in step 4.
  await page.getByRole("link", { name: new RegExp(arabicTitle) }).click();
  await expect(page.getByText(ar.eventEditor.banner.submitted)).toBeVisible();
  await expectNoAccessibilityViolations(page);
  await noOverflow(page);
  await shot(page, "ar-review");
});

test("Arabic editor steps render right to left at 360 px", async ({ page }) => {
  test.setTimeout(120_000);
  await mkdir(SCREENS, { recursive: true });
  await page.setViewportSize({ width: 360, height: 800 });
  const email = await authenticate(page, "user", "ar");
  await completeProfile(email);
  await seedOrganizer(email, "approved");
  const a = ar.eventEditor;
  await page.goto("/ar/organizer/events/new");
  await page.getByLabel(a.basics.title).fill("ملتقى التوظيف");
  // The page says what the button does next, and which language it guessed.
  // On phones the step names stay for the editor; the intro gives the count.
  await expect(page.getByRole("list", { name: a.stepsLabel })).toBeHidden();
  await expect(
    page.getByText(a.languageGuess.replace("{language}", ar.languageSwitcher.ar.name)),
  ).toBeVisible();
  const group = (legend: string) => page.getByRole("group", { name: legend, exact: true });
  // A way back to the list without creating anything.
  await expect(page.getByRole("link", { name: a.cancelNew })).toHaveAttribute(
    "href",
    "/ar/organizer/events",
  );
  // A past date is flagged before anything is saved; a later one clears the warning.
  await chooseDate(page, group(a.schedule.when).getByRole("button"), isoDay(-3));
  await expect(page.getByText(a.schedule.pastStart)).toBeVisible();
  await chooseDate(page, group(a.schedule.when).getByRole("button"), isoDay(40));
  await expect(page.getByText(a.schedule.pastStart)).toHaveCount(0);
  // The start proposes an end two hours later, until the organizer picks one.
  await chooseTime(page, group(a.schedule.when), "10:00");
  const endHour = group(a.schedule.endTime).locator('[data-time-part="hour"]');
  await expect(endHour).toContainText("12");
  const proposed = page.getByText(/نهاية مقترحة/);
  await expect(proposed).toBeVisible();
  await chooseTime(page, group(a.schedule.endTime), "18:00");
  await expect(proposed).toHaveCount(0);
  await expectNoAccessibilityViolations(page);
  await noOverflow(page);
  await shot(page, "ar-new");
  await page.getByRole("button", { name: a.start }).click();
  await expect(page).toHaveURL(/step=basics/);
  // The Arabic title made Arabic the language of the text.
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("ملتقى التوظيف");
  await expect(page.locator('input[name="translations.ar.title"]')).toBeVisible();
  for (const step of ["basics", "schedule", "registration", "details", "review"] as const) {
    await page.goto(page.url().replace(/step=\w+/, `step=${step}`));
    await expect(page.getByText(new RegExp(a.steps[step])).first()).toBeVisible();
    if (step === "registration") {
      // Retried until the choice shows: a tap before hydration does nothing yet.
      const preview = page.getByRole("region", { name: a.questions.preview });
      await expect(async () => {
        if (!(await preview.innerText()).includes("المستوى الدراسي"))
          await page.getByRole("button", { name: a.questions.presets.studentForum }).click();
        await expect(preview).toContainText("المستوى الدراسي", { timeout: 2_000 });
      }).toPass({ timeout: 20_000 });
      await expect(page.getByRole("status").filter({ hasText: a.save.saved })).toBeVisible({
        timeout: 15_000,
      });
    }
    await expectNoAccessibilityViolations(page);
    await noOverflow(page);
    await shot(page, `ar-${step}`);
  }
  // A one-day draft has exactly one day entry; incomplete drafts cannot be sent.
  await page.goto(page.url().replace(/step=\w+/, "step=review"));
  await expect(page.getByRole("button", { name: a.submit })).toBeDisabled();

  // A draft that is not needed is deleted from the list, after a confirmation.
  await page.goto("/ar/organizer/events?view=drafts");
  const remove = page.getByRole("button", {
    name: a.deleteDraft.named.replace("{title}", "ملتقى التوظيف"),
  });
  await remove.click();
  await page.getByRole("button", { name: a.deleteDraft.keep }).click();
  await remove.click();
  await page.getByRole("dialog").getByRole("button", { name: a.deleteDraft.confirm }).click();
  await expect(remove).toHaveCount(0);
});
