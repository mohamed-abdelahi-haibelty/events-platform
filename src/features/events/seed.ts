import { and, asc, eq, isNull } from "drizzle-orm";
import { addDays, setHours, startOfDay } from "date-fns";
import { TZDate } from "@date-fns/tz";
import type { Database, Transaction } from "@/db";
import { user } from "@/db/schema/auth";
import { organizers } from "@/db/schema/organizers";
import { events, eventDays, eventTranslations } from "@/db/schema/events";
import { cities, domains, eventTypes } from "@/db/schema/taxonomy";
import { mediaFolder } from "@/lib/cloudinary/media";
import { seedCoverId } from "@/lib/cloudinary/setup";
import { DEFAULT_TIME_ZONE } from "@/lib/config";
import { buildEventDays } from "@/features/events/lib/days";
import { generateEventSlug } from "@/features/events/lib/slug";
import { validateEvent } from "@/features/events/lib/validate-event";

const ACCOUNTS = [
  {
    id: "019cba22-0000-7000-8000-000000000001",
    name: "Catalogue démonstration A",
    email: "catalogue-a@example.test",
    role: "user",
  },
  {
    id: "019cba22-0000-7000-8000-000000000002",
    name: "Catalogue démonstration B",
    email: "catalogue-b@example.test",
    role: "user",
  },
  {
    id: "019cba22-0000-7000-8000-000000000003",
    name: "Catalogue démonstration admin",
    email: "catalogue-admin@example.test",
    role: "admin",
  },
] as const;
const EXAMPLES = [
  { fr: "Forum des métiers", ar: "منتدى المهن", offset: -20 },
  { fr: "Rencontres de la santé", en: "Health meetup", offset: -10 },
  { fr: "Atelier du numérique", ar: "ورشة التكنولوجيا", offset: -3 },
  { fr: "Salon de la formation", offset: 0 },
  { fr: "Conférence des entrepreneurs", ar: "مؤتمر رواد الأعمال", offset: 1 },
  { fr: "Journées de la culture", en: "Culture days", offset: 2 },
  { fr: "Forum de l’agriculture", offset: 3 },
  { fr: "Rencontres de l’énergie", ar: "لقاءات الطاقة", offset: 4 },
  { fr: "Atelier des associations", offset: 5 },
  { fr: "Salon de l’innovation", en: "Innovation fair", offset: 6 },
  { fr: "Conférence sur l’environnement", offset: 14 },
  { fr: "Journées du tourisme", ar: "أيام السياحة", offset: 21 },
  { fr: "Forum de l’industrie", offset: 30 },
  { fr: "Rencontres de la finance", en: "Finance meetup", offset: 45 },
  { fr: "Salon des initiatives", ar: "معرض المبادرات", offset: 60 },
];
async function seedOrganizers(tx: Transaction) {
  await tx
    .insert(user)
    .values([...ACCOUNTS])
    .onConflictDoNothing();
  const result: string[] = [];
  for (const [index, account] of ACCOUNTS.slice(0, 2).entries()) {
    const slug = `demonstration-${index + 1}`;
    await tx
      .insert(organizers)
      .values({
        ownerUserId: account.id,
        name: `Organisation de démonstration ${index + 1}`,
        slug,
        status: "approved",
        description: "Organisation fictive pour le catalogue de démonstration.",
        contactEmail: account.email,
        reviewedBy: ACCOUNTS[2].id,
        reviewedAt: new Date(),
      })
      .onConflictDoNothing();
    const [row] = await tx
      .select({ id: organizers.id })
      .from(organizers)
      .where(eq(organizers.slug, slug))
      .limit(1);
    if (!row) throw new Error("Missing catalogue organizer");
    result.push(row.id);
  }
  return result;
}

/**
 * Fail closed: the synthetic catalogue runs on development only. Staging (preview) gets
 * the showcase seed instead (`pnpm db:seed-showcase`); production and test never get either.
 */
export async function seedCatalogue(db: Database, now = new Date()) {
  const appEnv = process.env.APP_ENV;
  if (appEnv !== "development") return;
  // Covers uploaded once per environment folder by `pnpm cloudinary:setup`.
  const coverFolder = mediaFolder(appEnv, "event_cover");
  await db.transaction(async (tx) => {
    const ownerIds = await seedOrganizers(tx);
    const cityList = await tx
      .select({ id: cities.id })
      .from(cities)
      .orderBy(asc(cities.position), asc(cities.id))
      .limit(14);
    const domainList = await tx
      .select({ id: domains.id })
      .from(domains)
      .orderBy(asc(domains.position), asc(domains.id))
      .limit(14);
    const typeList = await tx
      .select({ id: eventTypes.id })
      .from(eventTypes)
      .orderBy(asc(eventTypes.position), asc(eventTypes.id))
      .limit(9);
    if (!cityList.length || !domainList.length || !typeList.length)
      throw new Error("Seed taxonomy before the catalogue");
    for (const [i, example] of EXAMPLES.entries()) {
      const startsAt = new Date(
        setHours(addDays(startOfDay(new TZDate(now, DEFAULT_TIME_ZONE)), example.offset), 10),
      );
      const endsAt = new Date(
        setHours(addDays(new TZDate(startsAt, DEFAULT_TIME_ZONE), i % 4 === 0 ? 2 : 0), 18),
      );
      const source = i === EXAMPLES.length - 1;
      const translations: Omit<typeof eventTranslations.$inferInsert, "eventId">[] = [
        {
          locale: "fr",
          title: example.fr,
          summary: "Événement fictif de démonstration.",
          description: "Exemple destiné au développement du catalogue; aucune inscription réelle.",
          program: [{ time: "10:00", title: "Accueil" }],
          targetAudience: "Public de démonstration",
        },
      ];
      if (example.ar)
        translations.push({ locale: "ar", title: example.ar, summary: "فعالية تجريبية" });
      if (example.en)
        translations.push({
          locale: "en",
          title: example.en,
          summary: "Synthetic demonstration event.",
        });
      const values = {
        slug: generateEventSlug(example.fr, `demo${String(i + 1).padStart(2, "0")}`),
        organizerId: source ? null : (ownerIds[i % 2] ?? null),
        createdBy: source ? ACCOUNTS[2].id : (ACCOUNTS[i % 2]?.id ?? ACCOUNTS[0].id),
        sourceLabel: source ? "Catalogue de démonstration" : null,
        sourceUrl: source ? "https://example.test/events" : null,
        status: "published" as const,
        domainId: domainList[i % domainList.length]?.id,
        eventTypeId: typeList[i % typeList.length]?.id,
        cityId: cityList[i % cityList.length]?.id,
        venueName: "Lieu de démonstration",
        coverPublicId: `${coverFolder}/${seedCoverId(i)}`,
        timezone: DEFAULT_TIME_ZONE,
        startsAt,
        endsAt,
        entryType: i % 3 === 0 ? ("paid" as const) : ("free" as const),
        capacity: i % 3 === 0 ? 100 : i % 3 === 1 ? 50 : null,
        priceText: i % 3 === 0 ? "Tarif indicatif à confirmer" : null,
        registeredCount: 0,
        showRegisteredCount: i % 2 === 0,
        registrationOpensAt: new Date(addDays(startsAt, -14)),
        registrationClosesAt: startsAt,
        ctaMode: source
          ? ("external_link" as const)
          : i === 12
            ? ("contact" as const)
            : i === 13
              ? ("none" as const)
              : ("register" as const),
        ctaUrl: source ? "https://example.test/initiatives" : null,
        seekingSponsors: i === 4,
        sponsorContactName: i === 4 ? "Contact démonstration" : null,
        sponsorContactEmail: i === 4 ? "sponsors@example.test" : null,
      };
      const built = buildEventDays(startsAt, endsAt, DEFAULT_TIME_ZONE, []);
      if (!built.ok) throw new Error("Invalid example event days");
      const { days } = built;
      if (validateEvent({ ...values, translations, days }).length)
        throw new Error("Invalid catalogue fixture");
      const [event] = await tx
        .insert(events)
        .values(values)
        .onConflictDoNothing({ target: events.slug })
        .returning({ id: events.id });
      if (!event) {
        // Catalogues seeded before covers existed get one; a chosen cover is kept.
        await tx
          .update(events)
          .set({ coverPublicId: values.coverPublicId })
          .where(and(eq(events.slug, values.slug), isNull(events.coverPublicId)));
        continue;
      }
      await tx
        .insert(eventTranslations)
        .values(translations.map((t) => ({ ...t, eventId: event.id })));
      await tx.insert(eventDays).values(days.map((d) => ({ ...d, eventId: event.id })));
    }
  });
}
