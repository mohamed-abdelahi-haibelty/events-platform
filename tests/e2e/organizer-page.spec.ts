import { expect, test } from "@playwright/test";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { v7 } from "uuid";

import { eventDays, events, eventTranslations } from "../../src/db/schema/events";
import { organizers } from "../../src/db/schema/organizers";
import { cities } from "../../src/db/schema/taxonomy";
import { deriveEventDays } from "../../src/features/events/lib/days";
import { getTestDatabaseUrl } from "../helpers/db";
import { seedRegistrationEvent } from "./helpers/registrations";

const PAST = 14;

/**
 * An organizer with every contact channel, a type and a city, no upcoming event and
 * `PAST` past events (the most recent one cancelled), so the list goes past its first 12.
 */
async function seedOrganizerWithHistory() {
  const base = await seedRegistrationEvent({ title: "Historique", startsInDays: -1 });
  const pool = new Pool({ connectionString: getTestDatabaseUrl(), max: 1 });
  try {
    const db = drizzle(pool);
    const [row] = await db
      .select({ event: events, slug: organizers.slug, cityName: cities.nameFr })
      .from(events)
      .innerJoin(organizers, eq(organizers.id, events.organizerId))
      .innerJoin(cities, eq(cities.id, events.cityId))
      .where(eq(events.id, base.id));
    if (!row?.event.organizerId) throw new Error("Missing organizer fixture");
    await db
      .update(organizers)
      .set({
        organizationType: "association",
        cityId: row.event.cityId,
        contactPhone: "+222 22 33 44 55",
        contactEmail: "contact@historique.test",
        websiteUrl: "https://historique.test",
      })
      .where(eq(organizers.id, row.event.organizerId));
    const { organizerId, createdBy, domainId, eventTypeId, cityId, venueName } = row.event;
    const fields = { organizerId, createdBy, domainId, eventTypeId, cityId, venueName };
    for (let index = 2; index <= PAST; index += 1) {
      const startsAt = new Date(Date.now() - index * 86_400_000);
      const endsAt = new Date(startsAt.getTime() + 3 * 3_600_000);
      // An event needs its translation in the same transaction (deferred check).
      await db.transaction(async (tx) => {
        const [event] = await tx
          .insert(events)
          .values({
            ...fields,
            slug: `historique-${index}-${v7().slice(-8)}`,
            status: index === 2 ? "cancelled" : "published",
            startsAt,
            endsAt,
          })
          .returning({ id: events.id });
        if (!event) throw new Error("Past event fixture was not inserted");
        await tx
          .insert(eventTranslations)
          .values({ eventId: event.id, locale: "fr", title: `Édition ${index}` });
        await tx.insert(eventDays).values(
          deriveEventDays(startsAt, endsAt, "Africa/Nouakchott").map((day) => ({
            ...day,
            eventId: event.id,
          })),
        );
      });
    }
    return { slug: row.slug, cityName: row.cityName };
  } finally {
    await pool.end();
  }
}

test("an organizer's page: every contact, its facts, cancelled past events and the full history", async ({
  page,
}) => {
  const organizer = await seedOrganizerWithHistory();
  await page.goto(`/fr/organisateurs/${organizer.slug}`);

  await expect(page.getByText("Organisateur vérifié")).toBeVisible();
  // Type, city and track record; the cancelled event is not part of the record.
  await expect(page.getByText(`${PAST - 1} événements organisés`)).toHaveText(
    `Association · ${organizer.cityName} · ${PAST - 1} événements organisés`,
  );

  await expect(page.getByRole("link", { name: "Appeler" })).toHaveAttribute(
    "href",
    "tel:+22222334455",
  );
  await expect(page.getByRole("link", { name: "E-mail" })).toHaveAttribute(
    "href",
    "mailto:contact@historique.test",
  );
  await expect(page.getByRole("link", { name: "Site web" })).toHaveAttribute(
    "href",
    "https://historique.test",
  );

  // No upcoming event: the empty state leads to the catalogue.
  await expect(page.getByText("Aucun événement à venir pour le moment.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Voir tous les événements" })).toBeVisible();

  const past = page.getByRole("region", { name: /Passés/ });
  await expect(past.getByRole("heading", { level: 2 })).toHaveText(`Passés${PAST}`);
  await expect(past.getByRole("link", { name: /Édition 2/ })).toContainText("Annulé");
  const rows = past.getByRole("link").filter({ visible: true });
  await expect(rows).toHaveCount(12);
  await past.getByText(`Voir les ${PAST} événements passés`).click();
  await expect(rows).toHaveCount(PAST);

  const structured = await page
    .locator('script[type="application/ld+json"]')
    .allTextContents()
    .then((all) => all.map((text) => JSON.parse(text) as Record<string, unknown>));
  expect(structured).toContainEqual(
    expect.objectContaining({ "@type": "Organization", sameAs: ["https://historique.test"] }),
  );

  await page.goto(`/ar/organizers/${organizer.slug}`);
  await expect(page.getByText(`نظّم ${PAST - 1} فعالية`)).toBeVisible();
});
