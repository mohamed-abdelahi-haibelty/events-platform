import { expect } from "@playwright/test";
import { test } from "./helpers/security-fixture";
import { drizzle } from "drizzle-orm/node-postgres";
import { eq } from "drizzle-orm";
import { Pool } from "pg";

import { supportRequests } from "../../src/db/schema/support-requests";
import { getTestDatabaseUrl } from "../helpers/db";
import { authenticate } from "./helpers/auth";
import { chooseOption } from "./helpers/fields";
import { giveEventTo } from "./helpers/registrants";
import { completeProfile, seedRegistrationEvent } from "./helpers/registrations";
import ar from "../../src/messages/ar.json";
import fr from "../../src/messages/fr.json";

// These journeys write fixtures straight into the local test database.
test.skip(Boolean(process.env.BASE_URL), "Local fixture journeys");

async function requestIdFor(eventId: string) {
  const pool = new Pool({ connectionString: getTestDatabaseUrl(), max: 1 });
  try {
    const [row] = await drizzle(pool)
      .select({ id: supportRequests.id })
      .from(supportRequests)
      .where(eq(supportRequests.eventId, eventId))
      .limit(1);
    if (!row) throw new Error("Support request not stored");
    return row.id;
  } finally {
    await pool.end();
  }
}

test("an organizer asks for communication help; the agency takes it on and replies", async ({
  browser,
}, testInfo) => {
  // Two people and about eight page loads.
  test.setTimeout(150_000);
  const organizerName = `Club entraide ${testInfo.project.name}`;
  const event = await seedRegistrationEvent({
    title: `Salon entraide ${testInfo.project.name}`,
    organizerName,
  });

  const organizerContext = await browser.newContext({ viewport: { width: 360, height: 800 } });
  const organizer = await organizerContext.newPage();
  const organizerEmail = await authenticate(organizer, "user", "fr");
  await completeProfile(organizerEmail);
  await giveEventTo(event.id, organizerEmail);

  // From the event's dashboard: the prompt opens the form with this event chosen.
  await organizer.goto(`/fr/organizer/events/${event.id}/overview`);
  await organizer
    .getByRole("navigation", { name: fr.eventOverview.shortcuts.title })
    .getByRole("link", { name: new RegExp(fr.organizerSidebar.support) })
    .click();
  await expect(
    organizer.getByRole("heading", { level: 1, name: fr.support.page.title }),
  ).toBeVisible();
  await expect(organizer.getByText(/^Pour l’événement/)).toContainText(
    `Salon entraide ${testInfo.project.name}`,
  );
  // Two taps: the need, then the number to call (already known). A detail is optional.
  await organizer.getByTestId("need-communication").click();
  const form = organizer.getByTestId("support-request-form");
  await expect(form.getByLabel(fr.support.page.phone)).not.toHaveValue("");
  await form.getByLabel(fr.support.page.detail).fill("Annoncer le salon à la radio.");
  await form.getByRole("button", { name: fr.support.page.submit }).click();
  const waiting = organizer.getByTestId("support-request").first();
  await expect(waiting).toHaveAttribute("data-progress", "waiting");
  await expect(waiting).toContainText("L’agence vous appelle au");
  expect(await organizer.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    360,
  );
  const requestId = await requestIdFor(event.id);

  // The administrator finds it among the new requests and handles it.
  const adminContext = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const admin = await adminContext.newPage();
  const adminEmail = await authenticate(admin, "admin", "fr");
  await admin.goto("/fr/admin/support?status=new");
  await admin.locator(`a[href$="/admin/support/${requestId}"]`).first().click();
  await expect(admin.getByRole("heading", { level: 1, name: "Communication" })).toBeVisible();
  await expect(admin.getByText("Annoncer le salon à la radio.")).toBeVisible();
  // The event's public information and its count only.
  await expect(admin.getByTestId("support-event")).toContainText("aucun inscrit");
  await expect(admin.getByTestId("agency-method")).toContainText("Méthode et tarifs");

  const assign = admin.getByTestId("support-assign-form");
  await chooseOption(admin, assign.getByLabel("Responsable"), adminEmail);
  await assign.getByRole("button", { name: "Attribuer" }).click();
  await expect(admin.getByText(`Attribuée à ${adminEmail}`)).toBeVisible();

  const status = admin.getByTestId("support-status-form");
  await chooseOption(admin, status.getByLabel("Passer à"), "Contacté");
  await status.getByRole("button", { name: "Changer le statut" }).click();
  await expect(admin.getByText("Statut : Contacté")).toBeVisible();

  const notes = admin.getByTestId("support-notes-form");
  await notes.getByLabel("Notes internes").fill("Budget à confirmer.");
  await notes.getByLabel("Note pour l’organisateur").fill("Nous vous appelons jeudi matin.");
  await notes.getByRole("button", { name: "Enregistrer" }).click();
  await expect(notes.getByRole("status")).toContainText("Enregistré.");
  await expect(admin.getByText("Note pour l’organisateur modifiée")).toBeVisible();

  // The organizer follows the request: status and the agency's reply, never internal notes.
  await organizer.goto("/fr/organizer/support");
  const card = organizer.getByTestId("support-request").first();
  await expect(card).toHaveAttribute("data-progress", "inProgress");
  await expect(card).toContainText(fr.support.page.progress.inProgress);
  await expect(card).toContainText("Nous vous appelons jeudi matin.");
  await expect(organizer.getByText("Budget à confirmer.")).toHaveCount(0);

  // Arabic, right to left, at 360 px.
  await organizer.goto("/ar/organizer/support");
  await expect(organizer.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(
    organizer.getByRole("heading", { level: 1, name: ar.support.page.title }),
  ).toBeVisible();
  await expect(organizer.getByTestId("support-request").first()).toContainText(
    ar.support.page.progress.inProgress,
  );
  expect(await organizer.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    360,
  );
  await organizerContext.close();
  await adminContext.close();
});
