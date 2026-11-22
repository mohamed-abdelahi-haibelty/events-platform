import { expect, test } from "@playwright/test";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

import { events } from "../../src/db/schema/events";
import { getTestDatabaseUrl } from "../helpers/db";
import { authenticate } from "./helpers/auth";
import { chooseOption } from "./helpers/fields";
import { seedRegistrationEvent } from "./helpers/registrations";

test.skip(Boolean(process.env.BASE_URL), "Local fixture journeys");

test("add a trilingual domain to the public filter and merge cities with a permanent redirect", async ({
  page,
}, testInfo) => {
  test.setTimeout(110_000);
  await page.setViewportSize({ width: 360, height: 800 });
  await authenticate(page, "admin");
  const suffix = testInfo.project.name;
  const add = async (kind: "domain" | "city", fr: string, ar: string, en: string, slug: string) => {
    await page.goto(`/fr/admin/taxonomy?kind=${kind}&edit=new`);
    await page.getByLabel("Nom en français").fill(fr);
    await page.getByLabel("Nom en arabe").fill(ar);
    await page.getByLabel("Nom en anglais").fill(en);
    await page.getByLabel("Identifiant URL").fill(slug);
    await page.getByRole("button", { name: "Ajouter une entrée" }).click();
    await expect(page).toHaveURL(new RegExp(`kind=${kind}$`));
    await expect(page.getByRole("heading", { name: fr, exact: true })).toBeVisible();
    return new URL(
      (await page.getByRole("link", { name: `Modifier ${fr}` }).getAttribute("href")) ?? "",
      page.url(),
    ).searchParams.get("edit");
  };
  const domain = `Astronomie ${suffix}`;
  await add("domain", domain, "علم الفلك", "Astronomy", `astronomy-${suffix}`);
  await page.goto("/fr/evenements");
  await page.getByRole("link", { name: /^Filtres/ }).click();
  await expect(
    page.getByRole("dialog", { name: "Filtres" }).getByText(domain, { exact: true }),
  ).toBeVisible();

  const from = `Ville source ${suffix}`;
  const to = `Ville cible ${suffix}`;
  const fromSlug = `city-source-${suffix}`;
  const toSlug = `city-target-${suffix}`;
  const sourceId = await add("city", from, "المدينة الأصلية", "Source city", fromSlug);
  const targetId = await add("city", to, "المدينة المستهدفة", "Target city", toSlug);
  if (!sourceId || !targetId) throw new Error("City fixture is missing");
  const eventTitle = `Événement fusion ${suffix}`;
  const event = await seedRegistrationEvent({ title: eventTitle });
  const pool = new Pool({ connectionString: getTestDatabaseUrl(), max: 1 });
  try {
    const db = drizzle(pool);
    await db.update(events).set({ cityId: sourceId }).where(eq(events.id, event.id));
    const oldPath = `/fr/evenements/ville/${fromSlug}`;
    const newPath = `/fr/evenements/ville/${toSlug}`;
    await page.goto(oldPath);
    await expect(page.getByRole("heading", { name: eventTitle })).toBeVisible();
    await page.goto("/fr/admin/taxonomy?kind=city");
    await page.getByRole("link", { name: `Fusionner ${from}` }).click();
    await chooseOption(page, page.getByLabel("Entrée de destination"), to);
    await page.getByRole("button", { name: "Aperçu de la fusion" }).click();
    await expect(page.getByText(oldPath, { exact: true })).toBeVisible();
    await expect(page.getByText(newPath, { exact: true })).toBeVisible();
    await expect(page.getByText(/1 événements/)).toBeVisible();
    await page.getByRole("button", { name: "Confirmer la fusion" }).click();
    await expect(page).toHaveURL(/kind=city$/);
    const response = await page.request.get(oldPath, { maxRedirects: 0 });
    expect(response.status()).toBe(308);
    expect(response.headers().location).toMatch(new RegExp(`${newPath}$`));
    expect(
      (await db.select({ cityId: events.cityId }).from(events).where(eq(events.id, event.id)))[0]
        ?.cityId,
    ).toBe(targetId);
    await page.goto(oldPath);
    await expect(page).toHaveURL(new RegExp(`${newPath}$`));
    await expect(page.getByRole("heading", { name: eventTitle })).toBeVisible();
    await page.goto("/ar/admin/taxonomy?kind=city");
    await expect(page.getByRole("heading", { level: 1, name: "التصنيفات" })).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      360,
    );
  } finally {
    await pool.end();
  }
});
