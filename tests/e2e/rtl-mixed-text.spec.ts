import { expect, test, type Locator } from "@playwright/test";
import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { events, eventTranslations } from "../../src/db/schema/events";
import { organizers } from "../../src/db/schema/organizers";
import { getTestDatabaseUrl } from "../helpers/db";
import { authenticate } from "./helpers/auth";
import { completeProfile } from "./helpers/organizer";
import { ORGANIZER_NAME, insertRegistration, seedRegistrationEvent } from "./helpers/registrations";

// In the Arabic interface, text written in a Latin script keeps its own direction: its
// punctuation stays at its end and a long value is cut from its own end.
const direction = (locator: Locator) =>
  locator.evaluate((element) => getComputedStyle(element).direction);
const style = (locator: Locator) =>
  locator.evaluate((element) => {
    const computed = getComputedStyle(element);
    return { align: computed.textAlign, font: computed.fontFamily };
  });

/** An event written only in Arabic (the fixture's French text removed), and its organizer page. */
async function seedArabicOnlyEvent(titleAr: string) {
  const event = await seedRegistrationEvent({ title: "Arabe seulement", titleAr });
  const pool = new Pool({ connectionString: getTestDatabaseUrl(), max: 1 });
  try {
    const db = drizzle(pool);
    await db
      .delete(eventTranslations)
      .where(and(eq(eventTranslations.eventId, event.id), eq(eventTranslations.locale, "fr")));
    const [organizer] = await db
      .select({ slug: organizers.slug })
      .from(organizers)
      .innerJoin(events, eq(events.organizerId, organizers.id))
      .where(eq(events.id, event.id));
    if (!organizer) throw new Error("Missing organizer fixture");
    return { ...event, organizerSlug: organizer.slug };
  } finally {
    await pool.end();
  }
}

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
    // The information tile and the organizer block both lead there.
    await page.getByRole("link", { name: ORGANIZER_NAME, exact: true }).first().click();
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

test.describe("event titles in another language than the page", () => {
  test("an Arabic event in a French list uses the Arabic font and keeps the card's alignment", async ({
    page,
  }) => {
    const event = await seedArabicOnlyEvent("أمسية شعرية مفتوحة");
    await page.goto(`/fr/organisateurs/${event.organizerSlug}`);
    const title = page.getByRole("heading", { name: /أمسية شعرية مفتوحة/ });
    await expect(title).toHaveAttribute("lang", "ar");
    expect(await direction(title)).toBe("rtl");
    const { align, font } = await style(title);
    // "end" of a right-to-left title is the left edge, like the rest of the French card.
    expect(align).toBe("end");
    // next/font names the Thmanyah family after its variable.
    expect(font).toMatch(/^"?arabic\b/);
  });

  test("a French event in the Arabic registrations list reads left to right", async ({ page }) => {
    const email = await authenticate(page, "user", "ar");
    await completeProfile(email);
    const event = await seedRegistrationEvent({ title: "Atelier photo : niveau 2" });
    await insertRegistration(event.id, { first: "سارة", last: "ولد أحمد" }, "confirmed", email);
    await page.goto("/ar/registrations");
    // Named by the next event's tile and by its row in the list.
    const title = page.getByRole("heading", { level: 3, name: /Atelier photo/ });
    await expect(title).toHaveAttribute("lang", "fr");
    expect(await direction(title)).toBe("ltr");
    expect((await style(title)).align).toBe("end");
  });
});
