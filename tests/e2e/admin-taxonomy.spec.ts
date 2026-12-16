import { randomUUID } from "node:crypto";
import { expect } from "@playwright/test";
import { eq } from "drizzle-orm";

import { events } from "../../src/db/schema/events";
import { checkAdminLayout } from "./helpers/admin-visual";
import { authenticate } from "./helpers/auth";
import { chooseOption } from "./helpers/fields";
import { seedRegistrationEvent } from "./helpers/registrations";
import { test } from "./helpers/taxonomy-fixture";

test.skip(Boolean(process.env.BASE_URL), "Local fixture journeys");

test("add a trilingual domain to the public filter and merge cities with a permanent redirect", async ({
  page,
  taxonomyDb: db,
}, testInfo) => {
  test.setTimeout(110_000);
  await page.setViewportSize({ width: 360, height: 800 });
  await authenticate(page, "admin");
  const suffix = `${testInfo.project.name}-${randomUUID().slice(0, 8)}`;
  const add = async (kind: "domain" | "city", fr: string, ar: string, en: string, slug: string) => {
    await page.goto(`/fr/admin/taxonomy?kind=${kind}&edit=new`);
    await expect(page.getByLabel("Nom en français")).toBeVisible();
    if (kind === "domain") {
      await checkAdminLayout(page, testInfo, "taxonomy-add-fr");
      await page.goto("/ar/admin/taxonomy?kind=domain&edit=new");
      await expect(page.getByLabel("الاسم بالعربية")).toBeVisible();
      await checkAdminLayout(page, testInfo, "taxonomy-add-ar");
      await page.goto("/fr/admin/taxonomy?kind=domain&edit=new");
    }
    await page.getByLabel("Nom en français").fill(fr);
    await page.getByLabel("Nom en arabe").fill(ar);
    await page.getByLabel("Nom en anglais").fill(en);
    await page.getByLabel("Identifiant URL").fill(slug);
    await page.getByRole("button", { name: "Ajouter", exact: true }).click();
    // The list confirms what was saved.
    await expect(page.getByRole("status").filter({ hasText: fr })).toBeVisible();
    await expect(page.getByRole("heading", { name: fr, exact: true })).toBeVisible();
    return new URL(
      (await page.getByRole("link", { name: `Modifier ${fr}` }).getAttribute("href")) ?? "",
      page.url(),
    ).searchParams.get("edit");
  };
  const domain = `Astronomie ${suffix}`;
  const domainId = await add("domain", domain, "علم الفلك", "Astronomy", `astronomy-${suffix}`);
  // The public filter offers a domain once it has an event.
  const eventTitle = `Salon fusion ${suffix}`;
  const event = await seedRegistrationEvent({ title: eventTitle });
  await db.update(events).set({ domainId }).where(eq(events.id, event.id));

  const from = `Ville source ${suffix}`;
  const to = `Ville cible ${suffix}`;
  const fromSlug = `city-source-${suffix}`;
  const toSlug = `city-target-${suffix}`;
  const sourceId = await add("city", from, "المدينة الأصلية", "Source city", fromSlug);
  const targetId = await add("city", to, "المدينة المستهدفة", "Target city", toSlug);
  if (!sourceId || !targetId) throw new Error("City fixture is missing");
  await db.update(events).set({ cityId: sourceId }).where(eq(events.id, event.id));
  await page.goto("/fr/evenements");
  await page.getByRole("link", { name: /^Filtres/ }).click();
  const filters = page.getByRole("dialog", { name: "Filtres" });
  const choice = filters.getByText(domain, { exact: true });
  await expect(choice).toBeAttached();
  // A long list folds its last choices.
  const folded = filters.locator("details", { has: choice });
  if (await folded.count()) await folded.locator("summary").click();
  await expect(choice).toBeVisible();
  const oldPath = `/fr/evenements/ville/${fromSlug}`;
  const newPath = `/fr/evenements/ville/${toSlug}`;
  await page.goto(oldPath);
  await expect(page.getByRole("heading", { name: eventTitle })).toBeVisible();
  await page.goto("/fr/admin/taxonomy?kind=city");
  await page.getByRole("link", { name: `Fusionner ${from}` }).click();
  await chooseOption(page, page.getByLabel("Entrée de destination"), to);
  // Choosing the target shows what the merge will do, without another button.
  await expect(page.getByText(oldPath, { exact: true })).toBeVisible();
  await expect(page.getByText(newPath, { exact: true })).toBeVisible();
  await expect(page.getByText(/Événements à déplacer : 1/)).toBeVisible();
  await checkAdminLayout(page, testInfo, "taxonomy-merge-fr");
  const previewUrl = new URL(page.url());
  await page.goto(`/ar${previewUrl.pathname.slice(3)}${previewUrl.search}`);
  await expect(page.getByRole("heading", { name: "معاينة الدمج" })).toBeVisible();
  await checkAdminLayout(page, testInfo, "taxonomy-merge-ar");
  await page.goto(previewUrl.href);
  await page.getByRole("button", { name: `Fusionner ${from} dans ${to}` }).click();
  await expect(
    page.getByRole("status").filter({ hasText: `« ${from} » est fusionnée dans « ${to} ».` }),
  ).toBeVisible();
  const response = await page.request.get(oldPath, { maxRedirects: 0 });
  expect(response.status()).toBe(308);
  expect(response.headers().location).toMatch(new RegExp(`${newPath}$`));
  for (const locale of ["ar", "en"]) {
    const localized = await page.request.get(`/${locale}/events/city/${fromSlug}`, {
      maxRedirects: 0,
    });
    expect(localized.status()).toBe(308);
    expect(localized.headers().location).toMatch(new RegExp(`/${locale}/events/city/${toSlug}$`));
  }
  expect(
    (await db.select({ cityId: events.cityId }).from(events).where(eq(events.id, event.id)))[0]
      ?.cityId,
  ).toBe(targetId);
  await page.goto(oldPath);
  await expect(page).toHaveURL(new RegExp(`${newPath}$`));
  await expect(page.getByRole("heading", { name: eventTitle })).toBeVisible();
  await page.goto("/ar/admin/taxonomy?kind=city");
  await expect(page.getByRole("heading", { level: 1, name: "المراجع" })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await checkAdminLayout(page, testInfo, "taxonomy-list-ar");
  await page.goto("/fr/admin/taxonomy?kind=city");
  await expect(page.getByRole("heading", { level: 1, name: "Référentiels" })).toBeVisible();
  await checkAdminLayout(page, testInfo, "taxonomy-list-fr");
});
