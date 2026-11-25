import { expect, test, type Locator } from "@playwright/test";
import { authenticate } from "./helpers/auth";
import { ORGANIZER_NAME, insertRegistration, seedRegistrationEvent } from "./helpers/registrations";

// In the Arabic interface, text written in a Latin script keeps its own direction: its
// punctuation stays at its end and a long value is cut from its own end.
const direction = (locator: Locator) =>
  locator.evaluate((element) => getComputedStyle(element).direction);

test.describe("Latin text in the Arabic interface", () => {
  test("a French event reads left to right on the Arabic event page", async ({ page }) => {
    const event = await seedRegistrationEvent({ title: "Journée portes ouvertes" });
    await page.goto(`/ar/events/${event.slug}`);
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    const title = page.getByRole("heading", { level: 1 });
    await expect(title).toContainText("Journée portes ouvertes");
    expect(await direction(title)).toBe("ltr");
    expect(await direction(page.getByText("Une journée pour choisir ses études."))).toBe("ltr");
  });

  test("the organizer's French description reads left to right", async ({ page }) => {
    const event = await seedRegistrationEvent({ title: "Forum page organisateur" });
    await page.goto(`/ar/events/${event.slug}`);
    await page.getByRole("link", { name: ORGANIZER_NAME, exact: true }).click();
    const description = page.getByText("Organisation fictive pour les tests d’inscription.");
    await expect(description).toBeVisible();
    expect(await direction(description)).toBe("ltr");
  });

  test("the card cuts the organizer name on its own, left to right", async ({ page }) => {
    const event = await seedRegistrationEvent({ title: "Carte mixte" });
    const token = await insertRegistration(event.id, { first: "سارة", last: "ولد أحمد" });
    await page.goto(`/ar/cards/${token}`);
    const line = page.getByText(/^شخص واحد ·/);
    await expect(line).toBeVisible();
    const name = line.getByText(ORGANIZER_NAME, { exact: true });
    expect(await direction(name)).toBe("ltr");
  });

  test("text typed in a field takes the direction of its content", async ({ page }) => {
    await authenticate(page, "user", "ar");
    await page.goto("/ar/welcome");
    const firstName = page.getByLabel("الاسم الأول");
    await expect(firstName).toBeEditable();
    expect(await firstName.evaluate((element) => getComputedStyle(element).unicodeBidi)).toBe(
      "plaintext",
    );
  });
});
