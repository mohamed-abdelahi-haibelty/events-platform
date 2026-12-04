import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { expect, type Page } from "@playwright/test";
import { test } from "./helpers/security-fixture";
import ar from "../../src/messages/ar.json";
import fr from "../../src/messages/fr.json";
import { authenticate } from "./helpers/auth";
import { expectNoAccessibilityViolations } from "./helpers/axe";
import { chooseDate, chooseOption, SEEDED_CITY } from "./helpers/fields";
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
async function setDateTime(page: Page, legend: string, date: string, time: string) {
  const group = page.getByRole("group", { name: legend, exact: true });
  await chooseDate(page, group.getByRole("button"), date);
  await group.getByLabel(e.time).fill(time);
}
async function next(page: Page, step: keyof typeof e.steps) {
  await page.getByRole("button", { name: e.continue }).click();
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
  await page.getByLabel(e.basics.title).fill(title);
  await setDateTime(page, e.schedule.start, isoDay(30), "09:00");
  await setDateTime(page, e.schedule.end, isoDay(32), "17:00");
  await expectNoAccessibilityViolations(page);
  await noOverflow(page);
  await page.getByRole("button", { name: e.createDraft }).click();

  // Step 1, with autosave: the draft is saved without a button, and resumes after a reload.
  await expect(page).toHaveURL(/\/fr\/organizer\/events\/[0-9a-f-]{36}\?step=basics/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
  await visible(page, e.basics.summary).fill("Rencontres entre étudiants et recruteurs.");
  await visible(page, e.basics.description).fill(
    "Trois jours de stands, d'ateliers CV et d'entretiens.",
  );
  await chooseOption(page, page.getByLabel(e.basics.domain));
  await chooseOption(page, page.getByLabel(e.basics.type));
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

  // Step 2: one entry per day of the multi-day event.
  await expect(page.getByText(/^Jour \d · /)).toHaveCount(3);
  await chooseOption(page, page.getByLabel(e.schedule.city), SEEDED_CITY);
  await page.getByLabel(e.schedule.venue, { exact: true }).fill("Palais des congrès");
  await page.getByLabel(e.schedule.dayLabel).nth(1).fill("Journée entretiens");
  await expectNoAccessibilityViolations(page);
  await noOverflow(page);
  await shot(page, "fr-schedule");
  await next(page, "programme");

  // Step 3: an ordered programme.
  await page.getByRole("button", { name: e.programme.add }).click();
  await visible(page, e.programme.time).fill("09:00");
  await visible(page, e.programme.title).fill("Accueil des participants");
  await next(page, "registration");

  // Step 4: paid entry requires a capacity.
  await page.getByText(e.registration.paid, { exact: true }).click();
  await expect(page.getByRole("switch", { name: new RegExp(e.registration.limit) })).toBeDisabled();
  await page.getByRole("button", { name: e.continue }).click();
  await expect(page.getByText(fr.validation.paidCapacity)).toBeVisible();
  await expect(page).toHaveURL(/step=registration/);
  await page.getByLabel(e.registration.capacity).fill("120");
  await expectNoAccessibilityViolations(page);
  await noOverflow(page);
  await shot(page, "fr-registration");
  await next(page, "media");
  await next(page, "sponsors");
  await next(page, "questions");

  // Questions: the MauriSup example from the student forum preset, well under two minutes.
  const q = e.questions;
  const started = Date.now();
  const shared = page.getByRole("group", { name: q.profileTitle });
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
  await page.getByRole("link", { name: new RegExp(title) }).click();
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
  const group = (legend: string) => page.getByRole("group", { name: legend, exact: true });
  await chooseDate(page, group(a.schedule.start).getByRole("button"), isoDay(40));
  await group(a.schedule.start).getByLabel(a.time).fill("10:00");
  await chooseDate(page, group(a.schedule.end).getByRole("button"), isoDay(40));
  await group(a.schedule.end).getByLabel(a.time).fill("18:00");
  await page.getByRole("button", { name: a.createDraft }).click();
  await expect(page).toHaveURL(/step=basics/);
  for (const step of ["basics", "schedule", "registration", "questions", "review"] as const) {
    await page.goto(page.url().replace(/step=\w+/, `step=${step}`));
    await expect(page.getByText(new RegExp(a.steps[step])).first()).toBeVisible();
    if (step === "questions") {
      await page.getByRole("button", { name: a.questions.presets.studentForum }).click();
      await expect(page.getByRole("region", { name: a.questions.preview })).toContainText(
        "المستوى الدراسي",
      );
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
});
