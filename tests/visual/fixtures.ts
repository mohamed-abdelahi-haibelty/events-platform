import { TZDate } from "@date-fns/tz";
import { addDays, differenceInCalendarDays, subDays, subMinutes } from "date-fns";
import { eq, inArray } from "drizzle-orm";
import { v7 } from "uuid";

import { user } from "../../src/db/schema/auth";
import { cardTemplateReviews } from "../../src/db/schema/card-template-reviews";
import { cardTemplates } from "../../src/db/schema/card-templates";
import { eventDays, events, eventTranslations } from "../../src/db/schema/events";
import { organizers } from "../../src/db/schema/organizers";
import { cities, domains, eventTypes } from "../../src/db/schema/taxonomy";
import { userInterests } from "../../src/db/schema/user-interests";
import { DEFAULT_CARD_DESIGN } from "../../src/features/cards/lib/template";
import { checkIn } from "../../src/features/checkin/service";
import { deriveEventDays } from "../../src/features/events/lib/days";
import { generateEventSlug } from "../../src/features/events/lib/slug";
import { validateEvent } from "../../src/features/events/lib/validate-event";
import { generateOrganizerSlug } from "../../src/features/organizers/lib/slug";
import { buildConsentFieldList } from "../../src/features/registrations/lib/consent-fields";
import { registerSchema } from "../../src/features/registrations/schemas";
import { registerForEvent } from "../../src/features/registrations/service";
import { mediaFolder } from "../../src/lib/cloudinary/media";
import { DEFAULT_TIME_ZONE, PRIVACY_POLICY_VERSION } from "../../src/lib/config";
import type { VisualDatabase } from "./database";

/**
 * The mockups' sample world (English Night, Rashed Al Majid, Sara Al Harbi, Comedy
 * Pod…), so that copy lengths match the references. Visual comparison only: these
 * posters carry other brands' logos, so this content is never seeded anywhere else.
 *
 * The mockups are drawn on Friday 13 November 2026. Every date is moved by the same
 * number of days to today, so relative copy ("dans 1 jour", "7 j") stays the same.
 */
const MOCKUP_TODAY = "2026-11-13";

/** Images served from the mockup export for covers whose public ID ends in `visual-<name>`. */
export const VISUAL_IMAGES = {
  "english-night": "english-night.jpg",
  "rashed-al-majid": "rashed-al-majid.jpg",
  "prison-island": "prison-island.jpg",
  theatre: "theatre.webp",
  benchmark: "benchmark.webp",
} as const;
type ImageName = keyof typeof VISUAL_IMAGES;

const TAXONOMY = {
  cities: [
    ["riyad", "Riyad", "الرياض", "Riyadh"],
    ["nouakchott", "Nouakchott", "نواكشوط", "Nouakchott"],
    ["nouadhibou", "Nouadhibou", "نواذيبو", "Nouadhibou"],
    ["kiffa", "Kiffa", "كيفة", "Kiffa"],
    ["rosso", "Rosso", "روصو", "Rosso"],
  ],
  domains: [
    ["humour", "Humour", "كوميديا", "Comedy"],
    ["musique", "Musique", "موسيقى", "Music"],
    ["culture", "Culture", "ثقافة", "Culture"],
    ["education", "Éducation", "تعليم", "Education"],
    ["tech", "Tech", "تقنية", "Tech"],
    ["sante", "Santé", "صحة", "Health"],
    ["emploi", "Emploi", "توظيف", "Jobs"],
    ["loisirs", "Loisirs", "ترفيه", "Leisure"],
  ],
  types: [
    ["stand-up", "Stand-up", "ستاند أب", "Stand-up"],
    ["concert", "Concert", "حفلة", "Concert"],
    ["spectacle", "Spectacle", "عرض", "Show"],
    ["salon", "Salon", "معرض", "Fair"],
    ["forum", "Forum", "منتدى", "Forum"],
  ],
} as const;

type Person = { key: string; first: string; last: string; phone: string; birth: string };

export const PEOPLE = {
  participant: {
    key: "sara",
    first: "Sara",
    last: "Al Harbi",
    phone: "+966551234567",
    birth: "1998-03-14",
  },
  organizer: {
    key: "faisal",
    first: "Faisal",
    last: "Al Shehri",
    phone: "+966501112233",
    birth: "1990-06-02",
  },
  admin: {
    key: "mohamed",
    first: "Mohamed",
    last: "H.",
    phone: "+22236000001",
    birth: "1988-01-20",
  },
  applicant: {
    key: "laila",
    first: "Laila",
    last: "Al Saud",
    phone: "+966503334455",
    birth: "1993-04-18",
  },
} as const satisfies Record<string, Person>;

/** Signs in with no profile yet: the first-sign-in onboarding. */
const NEWCOMER = "newcomer";

const OTHER_PARTICIPANTS: Person[] = [
  { key: "omar", first: "Omar", last: "Al Qahtani", phone: "+966509876543", birth: "1996-09-30" },
  { key: "nora", first: "Nora", last: "Al Dosari", phone: "+966542221188", birth: "2001-12-05" },
];

export const emailOf = (key: string) => `${key}@visual.example.test`;

type VisualEvent = {
  key: string;
  title: string;
  summary: string;
  date: string;
  start: string;
  end: string;
  domain: string;
  type: string;
  image?: ImageName;
  byOrganizer?: boolean;
  venue?: string;
  address?: string;
  description?: string;
  audience?: string;
  program?: [string, string][];
  seekingSponsors?: boolean;
  qr?: boolean;
  registeredCount?: number;
};

const EVENTS: VisualEvent[] = [
  {
    key: "rashed",
    title: "Rashed Al Majid",
    summary: "Nuit supplémentaire",
    date: "2026-11-14",
    start: "21:00",
    end: "23:30",
    domain: "musique",
    type: "concert",
    image: "rashed-al-majid",
    venue: "Arène Mohammed Abdu",
    address: "Boulevard Riyad",
  },
  {
    key: "english",
    title: "English Night",
    summary: "Stand-up en anglais par Comedy Pod",
    date: "2026-11-20",
    start: "21:00",
    end: "23:00",
    domain: "humour",
    type: "stand-up",
    image: "english-night",
    byOrganizer: true,
    venue: "Mukhraj 8, Murooj",
    address: "Mukhraj 8, Murooj",
    description:
      "Une soirée de stand-up en anglais avec des blagues toutes neuves. Entrée libre sur inscription, arrivée conseillée 30 minutes avant le début.",
    audience: "Adultes, 18 ans et +",
    program: [
      ["20:30", "Ouverture des portes"],
      ["21:00", "Première partie : nouveaux talents"],
      ["21:30", "Tête d’affiche : « New jokes out of the box »"],
      ["22:45", "Rencontre avec les humoristes"],
    ],
    seekingSponsors: true,
    qr: true,
  },
  {
    key: "prison",
    title: "Prison Island",
    summary: "Jeu d’évasion en équipe",
    date: "2026-11-28",
    start: "16:00",
    end: "22:00",
    domain: "loisirs",
    type: "salon",
    image: "prison-island",
    venue: "Boulevard World",
    address: "Hittin",
  },
  {
    key: "theatre",
    title: "Soirée au grand théâtre",
    summary: "Spectacle",
    date: "2026-12-05",
    start: "20:00",
    end: "22:30",
    domain: "culture",
    type: "spectacle",
    image: "theatre",
    venue: "Grand théâtre",
    address: "Al Olaya",
  },
  {
    key: "benchmark",
    title: "Benchmark Live",
    summary: "Grand show en arène",
    date: "2026-12-12",
    start: "20:00",
    end: "23:00",
    domain: "humour",
    type: "spectacle",
    image: "benchmark",
    venue: "Arène de Riyad",
    address: "King Fahd Road",
  },
  // Past events: Sara's history and Comedy Pod's previous nights.
  {
    key: "boardgames",
    title: "Soirée jeux de société",
    summary: "Jeux en équipe",
    date: "2026-10-24",
    start: "19:00",
    end: "23:00",
    domain: "loisirs",
    type: "salon",
  },
  {
    key: "shortfilms",
    title: "Festival du court-métrage",
    summary: "Projections et rencontres",
    date: "2026-10-03",
    start: "18:00",
    end: "23:00",
    domain: "culture",
    type: "spectacle",
  },
  {
    key: "nightphoto",
    title: "Atelier photo de nuit",
    summary: "Atelier pratique",
    date: "2026-09-19",
    start: "20:00",
    end: "23:00",
    domain: "culture",
    type: "salon",
  },
  {
    key: "octoberstandup",
    title: "Soirée stand-up d’octobre",
    summary: "Stand-up",
    date: "2026-10-24",
    start: "21:00",
    end: "23:00",
    domain: "humour",
    type: "stand-up",
    byOrganizer: true,
    registeredCount: 286,
  },
  {
    key: "openmic",
    title: "Open mic arabe",
    summary: "Scène ouverte",
    date: "2026-10-10",
    start: "21:00",
    end: "23:00",
    domain: "humour",
    type: "stand-up",
    byOrganizer: true,
    registeredCount: 142,
  },
  {
    key: "comedynight",
    title: "Comedy Night #12",
    summary: "Stand-up",
    date: "2026-09-26",
    start: "21:00",
    end: "23:00",
    domain: "humour",
    type: "stand-up",
    byOrganizer: true,
    registeredCount: 310,
  },
];

const CONSENT = registerSchema.shape.consent.parse({
  policyVersion: PRIVACY_POLICY_VERSION,
  fields: buildConsentFieldList([]),
});

export type VisualRefs = {
  events: Record<string, { id: string; slug: string }>;
  cards: Record<string, string>;
  organizerSlug: string;
  citySlug: string;
  domainSlug: string;
  emails: Record<"participant" | "organizer" | "admin" | "applicant" | "newcomer", string>;
};

function need<T>(value: T | undefined, what: string): T {
  if (value === undefined) throw new Error(`Visual fixture missing: ${what}`);
  return value;
}

/** Seeds the mockup world into the visual database and returns the ids the screens use. */
export async function seedVisualFixtures(db: VisualDatabase): Promise<VisualRefs> {
  const now = new Date();
  const today = new TZDate(now, DEFAULT_TIME_ZONE);
  const shift = differenceInCalendarDays(today, new TZDate(MOCKUP_TODAY, DEFAULT_TIME_ZONE));
  const at = (date: string, time: string) =>
    new Date(addDays(new TZDate(`${date}T${time}:00`, DEFAULT_TIME_ZONE), shift));

  const taxonomyIds = async (
    table: typeof cities | typeof domains | typeof eventTypes,
    rows: readonly (readonly [string, string, string, string])[],
  ) => {
    const result = await db
      .insert(table)
      .values(
        rows.map(([slug, fr, ar, en], index) => ({
          slug,
          nameFr: fr,
          nameAr: ar,
          nameEn: en,
          position: (index + 1) * 10,
        })),
      )
      .returning({ id: table.id, slug: table.slug });
    return new Map(result.map((r) => [r.slug, r.id]));
  };
  const cityIds = await taxonomyIds(cities, TAXONOMY.cities);
  const domainIds = await taxonomyIds(domains, TAXONOMY.domains);
  const typeIds = await taxonomyIds(eventTypes, TAXONOMY.types);
  const riyad = need(cityIds.get("riyad"), "Riyad");

  const people = [
    { ...PEOPLE.participant, role: "user" },
    { ...PEOPLE.organizer, role: "user" },
    { ...PEOPLE.admin, role: "admin" },
    { ...PEOPLE.applicant, role: "user" },
    ...OTHER_PARTICIPANTS.map((p) => ({ ...p, role: "user" })),
  ];
  const userIds = new Map<string, string>();
  for (const p of people) {
    const id = v7();
    userIds.set(p.key, id);
    await db.insert(user).values({
      id,
      name: `${p.first} ${p.last}`,
      email: emailOf(p.key),
      emailVerified: true,
      role: p.role,
      firstName: p.first,
      lastName: p.last,
      birthDate: p.birth,
      phone: p.phone,
      cityId: riyad,
      locale: "fr",
      profileCompletedAt: subDays(now, 60),
    });
  }
  await db
    .insert(user)
    .values({ id: v7(), name: "", email: emailOf(NEWCOMER), emailVerified: true });
  const userId = (key: string) => need(userIds.get(key), key);
  await db.insert(userInterests).values(
    ["humour", "musique"].map((slug) => ({
      userId: userId("sara"),
      domainId: need(domainIds.get(slug), slug),
    })),
  );

  const [organizer] = await db
    .insert(organizers)
    .values({
      ownerUserId: userId("faisal"),
      name: "Comedy Pod",
      slug: "comedy-pod",
      organizationType: "association",
      cityId: riyad,
      websiteUrl: "https://example.com",
      description: "Scène de stand-up à Riyad. Soirées en arabe et en anglais chaque semaine.",
      contactName: "Faisal Al Shehri",
      contactEmail: "contact@example.com",
      status: "approved",
      reviewedBy: userId("mohamed"),
      reviewedAt: subDays(now, 90),
    })
    .returning({ id: organizers.id, slug: organizers.slug });
  const organizerId = need(organizer, "Comedy Pod").id;
  await db.insert(organizers).values({
    ownerUserId: userId("laila"),
    name: "Riyadh Theatre Club",
    slug: "riyadh-theatre-club",
    organizationType: "association",
    cityId: riyad,
    contactName: "Laila Al Saud",
    contactEmail: "laila@example.com",
    status: "pending",
  });
  // The rest of the admin verification queue (admin-02), sent one and three days ago.
  await db.insert(organizers).values(
    (
      [
        ["omar", "Association Jeunes Talents", "nouakchott", 1],
        ["nora", "Tech Nouadhibou", "nouadhibou", 3],
      ] as const
    ).map(([owner, name, city, daysAgo]) => ({
      ownerUserId: userId(owner),
      name,
      slug: generateOrganizerSlug(name),
      organizationType: "association" as const,
      cityId: need(cityIds.get(city), city),
      contactName: name,
      contactEmail: `${owner}@example.com`,
      status: "pending" as const,
      createdAt: subDays(now, daysAgo),
    })),
  );

  const refs: VisualRefs = {
    events: {},
    cards: {},
    organizerSlug: "comedy-pod",
    citySlug: "riyad",
    domainSlug: "humour",
    emails: {
      participant: emailOf("sara"),
      organizer: emailOf("faisal"),
      admin: emailOf("mohamed"),
      applicant: emailOf("laila"),
      newcomer: emailOf(NEWCOMER),
    },
  };

  for (const [index, spec] of EVENTS.entries()) {
    const startsAt = at(spec.date, spec.start);
    const endsAt = at(spec.date, spec.end);
    const past = endsAt < now;
    const values = {
      slug: generateEventSlug(spec.title, `visual${String(index + 1).padStart(2, "0")}`),
      organizerId: spec.byOrganizer ? organizerId : null,
      createdBy: spec.byOrganizer ? userId("faisal") : userId("mohamed"),
      sourceLabel: spec.byOrganizer ? null : "Ajouté par l’équipe",
      sourceUrl: null,
      status: "published" as const,
      contentLocale: "fr" as const,
      isOnline: false,
      domainId: need(domainIds.get(spec.domain), spec.domain),
      eventTypeId: need(typeIds.get(spec.type), spec.type),
      cityId: riyad,
      venueName: spec.venue ?? "Riyad",
      venueAddress: spec.address ?? "Riyad",
      timezone: DEFAULT_TIME_ZONE,
      startsAt,
      endsAt,
      coverPublicId: spec.image
        ? `${mediaFolder("test", "event_cover")}/visual-${spec.image}`
        : null,
      entryType: "free" as const,
      priceText: null,
      capacity: null,
      registeredCount: 0,
      showRegisteredCount: false,
      registrationOpensAt: past ? subDays(startsAt, 21) : subDays(now, 7),
      registrationClosesAt: startsAt,
      ctaMode: "register" as const,
      ctaUrl: null,
      contactEmail: null,
      contactPhone: null,
      seekingSponsors: spec.seekingSponsors ?? false,
      sponsorContactName: spec.seekingSponsors ? "Faisal Al Shehri" : null,
      sponsorContactEmail: spec.seekingSponsors ? "sponsors@example.com" : null,
      qrEnabled: spec.qr ?? false,
    };
    const translations = [
      {
        locale: "fr" as const,
        title: spec.title,
        summary: spec.summary,
        description: spec.description ?? null,
        targetAudience: spec.audience ?? null,
        program: (spec.program ?? []).map(([time, title]) => ({ time, title })),
      },
    ];
    const days = deriveEventDays(startsAt, endsAt, DEFAULT_TIME_ZONE);
    const problems = validateEvent({ ...values, translations, days });
    if (problems.length) throw new Error(`Invalid visual event ${spec.key}: ${problems.join()}`);
    const id = await db.transaction(async (tx) => {
      const [row] = await tx.insert(events).values(values).returning({ id: events.id });
      const eventId = need(row, spec.key).id;
      await tx.insert(eventTranslations).values(translations.map((t) => ({ ...t, eventId })));
      await tx.insert(eventDays).values(days.map((d) => ({ ...d, eventId })));
      return eventId;
    });
    refs.events[spec.key] = { id, slug: values.slug };
  }

  const register = async (person: string, eventKey: string, when: Date) => {
    const event = need(refs.events[eventKey], eventKey);
    const result = await registerForEvent(db, {
      userId: userId(person),
      input: { eventId: event.id, answers: {}, consent: CONSENT },
      now: when,
    });
    return result;
  };
  const sara = await register("sara", "rashed", subDays(now, 6));
  refs.cards.rashed = sara.cardToken;
  refs.cards.english = (await register("sara", "english", subMinutes(now, 5))).cardToken;
  await register("omar", "english", subMinutes(now, 22));
  await register("nora", "english", subMinutes(now, 60));

  // Sara's past registrations: present at the first two, absent at the last.
  for (const [key, present] of [
    ["boardgames", true],
    ["shortfilms", true],
    ["nightphoto", false],
  ] as const) {
    const spec = need(
      EVENTS.find((e) => e.key === key),
      key,
    );
    const startsAt = at(spec.date, spec.start);
    const registered = await register("sara", key, subDays(startsAt, 3));
    if (!present) continue;
    const event = need(refs.events[key], key);
    const [day] = await db
      .select({ id: eventDays.id })
      .from(eventDays)
      .where(eq(eventDays.eventId, event.id));
    const arrival = new Date(startsAt.getTime() + 30 * 60_000);
    await checkIn(db, {
      eventId: event.id,
      registrationId: registered.registrationId,
      eventDayId: need(day, `${key} day`).id,
      override: false,
      method: "qr",
      actor: { userId: userId("mohamed"), role: "admin" },
      at: arrival,
      clientUuid: v7(),
      now: arrival,
    });
  }

  // The custom card pages: Comedy Night designs its card (18), Open mic approves the
  // design the team prepared (18c). Both need the active option.
  const cardEvent = (key: string) => need(refs.events[key], key).id;
  await db
    .update(events)
    .set({ customCardEnabled: true })
    .where(inArray(events.id, [cardEvent("comedynight"), cardEvent("openmic")]));
  const [design] = await db
    .insert(cardTemplates)
    .values({
      kind: "custom",
      organizerId,
      name: "Open mic arabe",
      config: DEFAULT_CARD_DESIGN,
      status: "draft",
    })
    .returning({ id: cardTemplates.id });
  await db
    .insert(cardTemplateReviews)
    .values({ eventId: cardEvent("openmic"), templateId: need(design, "card design").id });

  // Comedy Pod's past nights show their final registration totals.
  for (const spec of EVENTS.filter((e) => e.registeredCount !== undefined)) {
    await db
      .update(events)
      .set({ registeredCount: spec.registeredCount })
      .where(eq(events.id, need(refs.events[spec.key], spec.key).id));
  }
  return refs;
}
