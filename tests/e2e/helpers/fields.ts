import { expect, type Locator, type Page } from "@playwright/test";

/**
 * Chooses an option of a shadcn select (`FormSelect`) the way a user does: open the
 * trigger, tap the option. Without `name`, the first option is chosen. Returns the
 * chosen option's label.
 */
/**
 * The city to pick in a city field: a seeded one, never "the first option". The admin
 * taxonomy journey creates cities and merges them away while other journeys run, so the
 * first option can be gone by the time a form is submitted. Matched by prefix in French,
 * English and Arabic, because the taxonomy journey briefly renames it.
 */
export const SEEDED_CITY = /^(Nouakchott|نواكشوط)/;

export async function chooseOption(page: Page, trigger: Locator, name?: string | RegExp) {
  const listbox = page.getByRole("listbox");
  // Retried: a tap before hydration does not open the list yet.
  await expect(async () => {
    if (!(await listbox.isVisible())) await trigger.click();
    await expect(listbox).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 15_000 });
  const option = name
    ? listbox.getByRole("option", { name, exact: typeof name === "string" })
    : listbox.getByRole("option").first();
  const label = (await option.textContent())?.trim() ?? "";
  // Retried too: on a busy WebKit a tap during the opening animation can be ignored.
  await expect(async () => {
    if (await listbox.isVisible()) await option.click({ timeout: 1_000 });
    await expect(listbox).toBeHidden({ timeout: 1_000 });
  }).toPass({ timeout: 15_000 });
  return label;
}

/**
 * Picks an ISO date (`YYYY-MM-DD`) in a shadcn date picker (`DateField`): open it, set
 * the month and year dropdowns when the field has them, tap the day.
 */
export async function chooseDate(page: Page, trigger: Locator, isoDate: string) {
  const [year, month] = isoDate.split("-").map(Number);
  const day = page.locator(`[data-day="${isoDate}"] button`);
  const years = page.locator(".rdp-years_dropdown");
  // The field is a native date input until hydrated; then a button opening the picker.
  await expect(trigger).toHaveAttribute("aria-haspopup", "dialog");
  await expect(async () => {
    if (!(await years.isVisible()) && !(await page.locator(".rdp-root").isVisible()))
      await trigger.click();
    await expect(page.locator(".rdp-root")).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 15_000 });
  if (await years.isVisible()) {
    await years.selectOption(String(year));
    await page.locator(".rdp-months_dropdown").selectOption(String((month ?? 1) - 1));
  }
  await day.click();
  await expect(page.locator(".rdp-root")).toBeHidden();
}

/**
 * Picks a time (`HH:MM`) in the editor's time field (`TimeField`): the hour select,
 * then the minutes select. `scope` holds exactly one time field.
 */
export async function chooseTime(page: Page, scope: Locator, time: string) {
  const [hour = "", minute = "00"] = time.split(":");
  await chooseOption(page, scope.locator('[data-time-part="hour"]'), hour);
  if (minute !== "00") await chooseOption(page, scope.locator('[data-time-part="minute"]'), minute);
}
