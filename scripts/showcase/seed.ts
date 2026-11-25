import { readFile } from "node:fs/promises";

import { TZDate } from "@date-fns/tz";
import { addDays, addHours, addMinutes, setHours, startOfDay, subDays } from "date-fns";
import { and, asc, eq, inArray, like, or, sql } from "drizzle-orm";
import { v7 } from "uuid";

import type { Database } from "@/db";
import { user } from "@/db/schema/auth";
import { eventStaff } from "@/db/schema/event-staff";
import { emailOutbox } from "@/db/schema/email";
import { eventDays, events, eventTranslations } from "@/db/schema/events";
import { optionRequests } from "@/db/schema/options";
import { organizers } from "@/db/schema/organizers";
import { registrations } from "@/db/schema/registrations";
import { sponsorInquiries } from "@/db/schema/sponsor-inquiries";
import { cities, domains, eventTypes } from "@/db/schema/taxonomy";
import { checkIn } from "@/features/checkin/service";
import { deriveEventDays } from "@/features/events/lib/days";
import { generateEventSlug } from "@/features/events/lib/slug";
import { validateEvent } from "@/features/events/lib/validate-event";
import { buildConsentFieldList } from "@/features/registrations/lib/consent-fields";
import { registerSchema } from "@/features/registrations/schemas";
import { cancelRegistration, registerForEvent } from "@/features/registrations/service";
import { getAsset, uploadFixedAsset } from "@/lib/cloudinary/admin";
import { MEDIA_KIND_RULES, mediaFolder } from "@/lib/cloudinary/media";
import type { CloudinaryCredentials } from "@/lib/cloudinary/signature";
import { DEFAULT_TIME_ZONE, PRIVACY_POLICY_VERSION } from "@/lib/config";

import { SHOWCASE_EVENTS, type ShowcaseEvent, type ShowcaseText } from "./events";
import { SHOWCASE_ORGANIZERS } from "./organizers";
import { renderPosters } from "./posters";
import { CITY_NAMES, FILLER_TEMPLATES, FIRST_NAMES, LAST_NAMES } from "./people";

/** The tester's own accounts (Gmail aliases), given on the command line, never committed. */
export type TesterEmails = { admin: string; organizer: string; agent: string; participant: string };

const ASSETS = "scripts/assets/showcase";
const DEMO_USERS = 320;
const CONSENT = registerSchema.shape.consent.parse({
  policyVersion: PRIVACY_POLICY_VERSION,
  fields: buildConsentFieldList([]),
});

type Ids = Map<string, string>;
const need = (map: Ids, key: string) => {
  const value = map.get(key);
  if (!value) throw new Error(`Unknown showcase reference: ${key}`);
  return value;
};

/** Day stamp of a seed run, so a reseed on another day draws fresh posters with its dates. */
const runDay = (now: Date) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: DEFAULT_TIME_ZONE }).format(now).replaceAll("-", "");

const posterId = (key: string, now: Date) =>
  `${mediaFolder("preview", "event_cover")}/showcase-poster-${key}-${runDay(now)}`;

/**
 * Uploads the organizer logos once, then draws one poster per event (its own photo, title,
 * dates and place) and uploads it as the event cover. Assets that already exist are kept.
 */
export async function uploadShowcaseMedia(credentials: CloudinaryCredentials, now: Date) {
  let uploaded = 0;
  let total = 0;
  const upload = async (kind: "event_cover" | "organizer_logo", publicId: string, file: Blob) => {
    total += 1;
    if (await getAsset(credentials, publicId, "upload")) return;
    const folder = mediaFolder("preview", kind);
    await uploadFixedAsset(credentials, file, {
      asset_folder: folder,
      public_id: publicId.slice(folder.length + 1),
      upload_preset: MEDIA_KIND_RULES[kind].preset,
    });
    uploaded += 1;
  };
  for (const o of SHOWCASE_ORGANIZERS) {
    const png = await readFile(`${ASSETS}/logos/${o.key}.png`);
    await upload("organizer_logo", logoId(o.key), new Blob([png], { type: "image/png" }));
  }
  const jobs = showcaseSpecs().map((spec) => ({ spec, ...eventWindow(spec, now) }));
  for await (const poster of renderPosters(jobs, `${ASSETS}/covers`)) {
    const file = new Blob([new Uint8Array(poster.jpeg)], { type: "image/jpeg" });
    await upload("event_cover", posterId(poster.key, now), file);
  }
  return { total, uploaded };
}

const logoId = (key: string) => `${mediaFolder("preview", "organizer_logo")}/showcase-${key}`;

async function taxonomy(db: Database) {
  const [c, d, t] = await Promise.all([
    db.select({ id: cities.id, slug: cities.slug }).from(cities),
    db.select({ id: domains.id, slug: domains.slug }).from(domains),
    db.select({ id: eventTypes.id, slug: eventTypes.slug }).from(eventTypes),
  ]);
  if (!c.length || !d.length || !t.length) throw new Error("Seed the taxonomy first");
  const toMap = (rows: { id: string; slug: string }[]): Ids =>
    new Map(rows.map((r) => [r.slug, r.id]));
  return { cities: toMap(c), domains: toMap(d), types: toMap(t) };
}

type Person = {
  email: string;
  firstName: string;
  lastName: string;
  role?: "user" | "admin";
  city: string;
  locale: "fr" | "ar";
  phone: string;
  birthDate: string;
};

/** Creates or completes accounts by email; returns their ids by email. */
async function upsertPeople(db: Database, people: Person[], cityIds: Ids): Promise<Ids> {
  const now = new Date();
  for (let i = 0; i < people.length; i += 200) {
    const batch = people.slice(i, i + 200).map((p) => ({
      id: v7(),
      name: `${p.firstName} ${p.lastName}`,
      email: p.email.toLowerCase(),
      emailVerified: true,
      role: p.role ?? "user",
      firstName: p.firstName,
      lastName: p.lastName,
      birthDate: p.birthDate,
      phone: p.phone,
      cityId: need(cityIds, p.city),
      locale: p.locale,
      profileCompletedAt: now,
    }));
    await db
      .insert(user)
      .values(batch)
      .onConflictDoUpdate({
        target: user.email,
        set: { role: sqlExcluded("role"), profileCompletedAt: sqlExcluded("profile_completed_at") },
      });
  }
  const rows = await db
    .select({ id: user.id, email: user.email })
    .from(user)
    .where(
      inArray(
        user.email,
        people.map((p) => p.email.toLowerCase()),
      ),
    );
  return new Map(rows.map((r) => [r.email, r.id]));
}

// Keeps an existing account's id and name; only the role and completion are refreshed.
const sqlExcluded = (column: string) => sql.raw(`excluded.${column}`);

function demoPeople(): Person[] {
  const citiesCycle = ["nouakchott", "nouakchott", "nouadhibou", "rosso", "kiffa", "atar", "kaedi"];
  return Array.from({ length: DEMO_USERS }, (_, i) => {
    const first = FIRST_NAMES[i % FIRST_NAMES.length] ?? "Mohamed";
    const last = LAST_NAMES[(i * 7) % LAST_NAMES.length] ?? "Ba";
    const slug = `${first}.${last}`
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/[^a-z.]+/g, "");
    return {
      email: `${slug}.${i + 1}@example.test`,
      firstName: first,
      lastName: last,
      city: citiesCycle[i % citiesCycle.length] ?? "nouakchott",
      locale: i % 3 === 0 ? "ar" : "fr",
      phone: `+222${[2, 3, 4][i % 3]}${String(1000000 + i * 7919).slice(-7)}`,
      birthDate: `${1975 + (i % 30)}-${String((i % 12) + 1).padStart(2, "0")}-${String((i % 27) + 1).padStart(2, "0")}`,
    };
  });
}

function testerPeople(emails: TesterEmails): Person[] {
  const base = { city: "nouakchott", locale: "fr" as const, birthDate: "1995-04-12" };
  return [
    {
      ...base,
      email: emails.admin,
      firstName: "Aminetou",
      lastName: "Admin",
      role: "admin",
      phone: "+22236000001",
    },
    {
      ...base,
      email: emails.organizer,
      firstName: "Mariem",
      lastName: "Ahmed",
      phone: "+22236000002",
    },
    { ...base, email: emails.agent, firstName: "Cheikh", lastName: "Sy", phone: "+22236000003" },
    {
      ...base,
      email: emails.participant,
      firstName: "Mohamed",
      lastName: "Lemine",
      phone: "+22236000004",
    },
  ];
}

const translation = (locale: "fr" | "ar", text: ShowcaseText) => ({
  locale,
  title: text.title,
  summary: text.summary || null,
  description: text.description || null,
  targetAudience: text.audience || null,
  program: text.program.map(([time, title, speaker]) => ({
    time,
    title,
    ...(speaker ? { speaker } : {}),
  })),
});

/** Start and end of a showcase event, relative to the seed day in the platform time zone. */
export function eventWindow(spec: ShowcaseEvent, now: Date) {
  const day = startOfDay(new TZDate(now, DEFAULT_TIME_ZONE));
  return {
    startsAt: new Date(setHours(addDays(day, spec.offset), spec.startHour)),
    endsAt: new Date(setHours(addDays(day, spec.offset + spec.days - 1), spec.endHour)),
  };
}

/** Every showcase event: the hand-written ones, then the generated ones. */
export const showcaseSpecs = (): ShowcaseEvent[] => [...SHOWCASE_EVENTS, ...fillerEvents()];

type Built = { key: string; id: string; spec: ShowcaseEvent; startsAt: Date };

/** Inserts one event with its translations and days; an existing slug is left unchanged. */
async function insertEvent(
  db: Database,
  spec: ShowcaseEvent,
  refs: { tax: Awaited<ReturnType<typeof taxonomy>>; orgs: Ids; owners: Ids; adminId: string },
  now: Date,
): Promise<Built> {
  const { startsAt, endsAt } = eventWindow(spec, now);
  const past = endsAt < now;
  const started = startsAt < now;
  const opensAt = started ? subDays(startsAt, 21) : subDays(now, 7);
  const organizerId = spec.organizer ? need(refs.orgs, spec.organizer) : null;
  const status = spec.status ?? "published";
  const values = {
    slug: generateEventSlug(
      spec.fr.title || spec.ar.title,
      `sc${spec.key}`.padEnd(6, "0").slice(0, 12),
    ),
    organizerId,
    createdBy: spec.organizer ? need(refs.owners, spec.organizer) : refs.adminId,
    sourceLabel: spec.organizer ? null : (spec.sourceLabel ?? "Ajouté par l’équipe Events.mr"),
    sourceUrl: spec.organizer ? null : (spec.ctaUrl ?? null),
    status,
    contentLocale: spec.arabicOnly ? ("ar" as const) : ("fr" as const),
    submittedAt: status === "submitted" ? subDays(now, 1) : null,
    isOnline: spec.isOnline ?? false,
    domainId: need(refs.tax.domains, spec.domain),
    eventTypeId: need(refs.tax.types, spec.type),
    cityId: need(refs.tax.cities, spec.city),
    venueName: spec.venue,
    venueAddress: spec.address,
    timezone: DEFAULT_TIME_ZONE,
    startsAt,
    endsAt,
    coverPublicId: posterId(spec.key, now),
    entryType: spec.entry,
    priceText: spec.priceText ?? null,
    capacity: spec.capacity ?? null,
    registeredCount: 0,
    showRegisteredCount: spec.showCount ?? false,
    registrationOpensAt: spec.cta === "register" ? opensAt : null,
    // A live multi-day festival keeps taking registrations until its last day.
    registrationClosesAt: spec.cta === "register" ? (started && !past ? endsAt : startsAt) : null,
    ctaMode: spec.cta,
    ctaUrl: spec.cta === "external_link" ? (spec.ctaUrl ?? null) : null,
    contactEmail: spec.cta === "contact" ? "contact@example.com" : null,
    contactPhone: spec.cta === "contact" ? "+22236123456" : null,
    seekingSponsors: spec.seekingSponsors ?? false,
    sponsorContactName: spec.seekingSponsors ? "Mariem Ahmed" : null,
    sponsorContactEmail: spec.seekingSponsors ? "sponsors@example.com" : null,
    qrEnabled: spec.qr ?? false,
  };
  const translations = spec.arabicOnly
    ? [translation("ar", spec.ar)]
    : [translation("fr", spec.fr), translation("ar", spec.ar)];
  const days = deriveEventDays(startsAt, endsAt, DEFAULT_TIME_ZONE);
  const problems = validateEvent({ ...values, translations, days });
  if (problems.length)
    throw new Error(`Invalid showcase event ${spec.key}: ${JSON.stringify(problems)}`);
  const created = await db.transaction(async (tx) => {
    const [row] = await tx
      .insert(events)
      .values(values)
      .onConflictDoNothing({ target: events.slug })
      .returning({ id: events.id });
    if (!row) return null;
    await tx.insert(eventTranslations).values(translations.map((t) => ({ ...t, eventId: row.id })));
    await tx.insert(eventDays).values(days.map((d) => ({ ...d, eventId: row.id })));
    return row;
  });
  if (created) return { key: spec.key, id: created.id, spec, startsAt };
  const [existing] = await db
    .select({ id: events.id })
    .from(events)
    .where(eq(events.slug, values.slug));
  if (!existing) throw new Error(`Missing showcase event ${spec.key}`);
  return { key: spec.key, id: existing.id, spec, startsAt };
}

function fillerEvents(): ShowcaseEvent[] {
  const cityKeys = Object.keys(CITY_NAMES);
  const orgs = SHOWCASE_ORGANIZERS.filter((o) => o.status === "approved" && o.owner === "demo");
  return FILLER_TEMPLATES.map((t, i): ShowcaseEvent => {
    const city = cityKeys[(i * 5) % cityKeys.length] ?? "nouakchott";
    const names = CITY_NAMES[city] ?? { fr: city, ar: city };
    const text = (locale: "fr" | "ar"): ShowcaseText => ({
      title: locale === "fr" ? t.fr : t.ar,
      summary: locale === "fr" ? t.frSummary : t.arSummary,
      description:
        locale === "fr"
          ? `${t.frSummary} Rendez-vous à ${names.fr}, places limitées : inscrivez-vous pour recevoir votre carte d’entrée.`
          : `${t.arSummary} الموعد في ${names.ar}، والأماكن محدودة: سجّل لتصلك بطاقة الدخول.`,
      audience: locale === "fr" ? "Tout public" : "لجميع الفئات",
      program: [[`${10 + (i % 8)}:00`, locale === "fr" ? "Accueil" : "الاستقبال"]],
    });
    return {
      key: `fill${String(i + 1).padStart(2, "0")}`,
      organizer: orgs[i % orgs.length]?.key ?? null,
      cover: t.cover,
      domain: t.domain,
      type: t.type,
      city,
      offset: 1 + ((i * 11) % 90),
      startHour: 10 + (i % 8),
      endHour: 20,
      days: 1,
      venue: t.venue,
      address: `${t.venue}, ${names.fr}`,
      entry: "free",
      capacity: 40 + (i % 3) * 30,
      showCount: i % 2 === 0,
      cta: "register",
      registrations: (i * 13) % 35,
      fr: text("fr"),
      ar: text("ar"),
    };
  });
}

/** Registers `count` demo people through the real service, at a time inside the window. */
async function fill(db: Database, built: Built, people: string[], now: Date) {
  const target = built.spec.registrations ?? 0;
  const at = built.startsAt < now ? subDays(built.startsAt, 2) : now;
  const ids: string[] = [];
  for (const userId of people.slice(0, target)) {
    const result = await registerForEvent(db, {
      userId,
      input: { eventId: built.id, answers: {}, consent: CONSENT },
      now: at,
    });
    ids.push(result.registrationId);
  }
  return ids;
}

async function checkInPeople(
  db: Database,
  built: Built,
  registrationIds: string[],
  actorId: string,
  now: Date,
) {
  const count = built.spec.checkIns ?? 0;
  if (!count) return 0;
  const days = await db
    .select({ id: eventDays.id, startsAt: eventDays.startsAt, endsAt: eventDays.endsAt })
    .from(eventDays)
    .where(eq(eventDays.eventId, built.id))
    .orderBy(asc(eventDays.dayDate));
  // Past days only: today's door stays for the tester and the scan agent.
  const pastDays = days.filter((d) => d.endsAt < now);
  let done = 0;
  for (const [index, registrationId] of registrationIds.slice(0, count).entries()) {
    const day = pastDays[index % Math.max(pastDays.length, 1)];
    if (!day) break;
    const at = addMinutes(day.startsAt, 10 + (index % 90));
    const result = await checkIn(db, {
      eventId: built.id,
      registrationId,
      eventDayId: day.id,
      override: false,
      method: index % 6 === 0 ? "manual" : "qr",
      actor: { userId: actorId, role: "user" },
      at,
      clientUuid: v7(),
      now: at,
    });
    if (result.ok) done += 1;
  }
  return done;
}

export async function seedShowcase(db: Database, emails: TesterEmails, now = new Date()) {
  if (process.env.APP_ENV !== "preview") throw new Error("The showcase seed runs on staging only");
  const tax = await taxonomy(db);

  const testers = await upsertPeople(db, testerPeople(emails), tax.cities);
  const adminId = need(testers, emails.admin.toLowerCase());
  const organizerId = need(testers, emails.organizer.toLowerCase());
  const agentId = need(testers, emails.agent.toLowerCase());
  const participantId = need(testers, emails.participant.toLowerCase());

  const demo = demoPeople();
  const demoIds = await upsertPeople(db, demo, tax.cities);
  const demoList = demo.map((p) => need(demoIds, p.email));

  // Organizers: the tester owns Sahel Culture; demo accounts own the others.
  const orgs: Ids = new Map();
  const owners: Ids = new Map();
  for (const [index, o] of SHOWCASE_ORGANIZERS.entries()) {
    const ownerId =
      o.owner === "organizer" ? organizerId : (demoList[DEMO_USERS - 1 - index] ?? adminId);
    await db
      .insert(organizers)
      .values({
        ownerUserId: ownerId,
        name: o.name,
        slug: o.key,
        organizationType: o.type,
        cityId: need(tax.cities, o.city),
        logoPublicId: logoId(o.key),
        websiteUrl: o.websiteUrl,
        description: o.description,
        contactName: o.contactName,
        contactEmail: o.owner === "organizer" ? emails.organizer : `contact@${o.key}.example.com`,
        contactPhone: o.contactPhone,
        status: o.status,
        reviewedBy: o.status === "approved" ? adminId : null,
        reviewedAt: o.status === "approved" ? subDays(now, 30) : null,
      })
      .onConflictDoNothing();
    const [row] = await db
      .select({ id: organizers.id, ownerUserId: organizers.ownerUserId })
      .from(organizers)
      .where(eq(organizers.slug, o.key));
    if (!row) throw new Error(`Missing organizer ${o.key}`);
    orgs.set(o.key, row.id);
    owners.set(o.key, row.ownerUserId);
  }

  const refs = { tax, orgs, owners, adminId };
  const specs = showcaseSpecs();
  const built: Built[] = [];
  for (const spec of specs) built.push(await insertEvent(db, spec, refs, now));
  const byKey = new Map(built.map((b) => [b.key, b]));

  // Paid QR option: active where the spec says so, one fresh request for the admin queue.
  for (const b of built) {
    const existing = await db
      .select({ id: optionRequests.id })
      .from(optionRequests)
      .where(and(eq(optionRequests.eventId, b.id), eq(optionRequests.option, "qr_scan")));
    if (existing.length || !b.spec.organizer) continue;
    const requestedBy = need(owners, b.spec.organizer);
    if (b.spec.qr) {
      await db.insert(optionRequests).values({
        eventId: b.id,
        option: "qr_scan",
        status: "active",
        requestNote: "Entrée par QR code à la porte.",
        quoteAmount: 1500000,
        quoteCurrency: "MRU",
        quoteValidUntil: addDays(now, 30).toISOString().slice(0, 10),
        quotedAt: subDays(now, 20),
        paymentDate: subDays(now, 18).toISOString().slice(0, 10),
        paymentMethod: "Virement bancaire",
        invoiceNumber: `EVT-2026-${b.key.toUpperCase()}`,
        paidAt: subDays(now, 18),
        activatedAt: subDays(now, 18),
        requestedBy,
        handledBy: adminId,
      });
    } else if (b.spec.qrRequested) {
      await db.insert(optionRequests).values({
        eventId: b.id,
        option: "qr_scan",
        status: "requested",
        requestNote: "Environ 150 participants sur deux jours, scan à l’entrée.",
        requestedBy,
      });
    }
  }

  // Registrations through the real service, events in parallel (each one in order).
  const already = await db
    .select({ eventId: registrations.eventId })
    .from(registrations)
    .where(
      inArray(
        registrations.eventId,
        built.map((b) => b.id),
      ),
    );
  const seeded = new Set(already.map((r) => r.eventId));
  const pending = built.filter((b) => (b.spec.registrations ?? 0) > 0 && !seeded.has(b.id));
  let registered = 0;
  let checkedIn = 0;
  const queue = [...pending];
  await Promise.all(
    Array.from({ length: 6 }, async () => {
      for (let b = queue.shift(); b; b = queue.shift()) {
        const offset = (b.key.charCodeAt(0) * 17) % 40;
        const people = [...demoList.slice(offset), ...demoList.slice(0, offset)];
        const ids = await fill(db, b, people, now);
        registered += ids.length;
        checkedIn += await checkInPeople(db, b, ids, need(owners, b.spec.organizer ?? ""), now);
      }
    }),
  );

  // The tester participant: upcoming, live, past (attended) and cancelled cards.
  const mine = async (key: string) => {
    const b = byKey.get(key);
    if (!b) throw new Error(`Missing ${key}`);
    const at = b.startsAt < now ? subDays(b.startsAt, 1) : now;
    return registerForEvent(db, {
      userId: participantId,
      input: { eventId: b.id, answers: {}, consent: CONSENT },
      now: at,
    });
  };
  const sahelId = byKey.get("sahel26")?.id;
  if (sahelId && !seeded.has(sahelId)) {
    await mine("sahel26");
    await mine("rythmes");
    await mine("hack26");
    const past = await mine("cineclub");
    const cine = byKey.get("cineclub");
    if (cine) {
      const [day] = await db
        .select({ id: eventDays.id, startsAt: eventDays.startsAt })
        .from(eventDays)
        .where(eq(eventDays.eventId, cine.id));
      if (day)
        await checkIn(db, {
          eventId: cine.id,
          registrationId: past.registrationId,
          eventDayId: day.id,
          override: false,
          method: "qr",
          actor: { userId: organizerId, role: "user" },
          at: addHours(day.startsAt, 0.5),
          clientUuid: v7(),
          now: addHours(day.startsAt, 0.5),
        });
    }
    const cancelled = await mine("womentech");
    await cancelRegistration(db, {
      userId: participantId,
      registrationId: cancelled.registrationId,
      now,
    });
  }

  // Scan agent: door access to the live festival and the next big one.
  for (const key of ["rythmes", "sahel26"]) {
    const b = byKey.get(key);
    if (!b) continue;
    await db
      .insert(eventStaff)
      .values({
        eventId: b.id,
        email: emails.agent.toLowerCase(),
        userId: agentId,
        role: "scan_agent",
        invitedBy: organizerId,
      })
      .onConflictDoNothing();
  }

  // Sponsors writing to the festival that seeks sponsors.
  const sahel = byKey.get("sahel26");
  if (sahel) {
    const has = await db
      .select({ id: sponsorInquiries.id })
      .from(sponsorInquiries)
      .where(eq(sponsorInquiries.eventId, sahel.id))
      .limit(1);
    if (!has.length)
      await db.insert(sponsorInquiries).values([
        {
          eventId: sahel.id,
          name: "Ahmedou Ould Sidi",
          company: "Mauritel",
          email: "partenariats@example.com",
          phone: "+22245001122",
          message:
            "Bonjour, nous aimerions sponsoriser la grande scène du festival. Pouvez-vous nous envoyer votre dossier de partenariat ?",
          locale: "fr",
          status: "new",
        },
        {
          eventId: sahel.id,
          name: "Khadija Mint Brahim",
          company: "Banque du Sahel",
          email: "communication@example.com",
          phone: "+22245002233",
          message:
            "Notre banque souhaite tenir un stand et offrir des bouteilles d’eau aux spectateurs. Quelles sont les options ?",
          locale: "fr",
          status: "read",
        },
        {
          eventId: sahel.id,
          name: "سيدي محمد ولد أحمد",
          company: "شركة الصحراء للنقل",
          email: "transport@example.com",
          phone: "+22245003344",
          message: "نرغب في توفير النقل المجاني للفنانين مقابل ظهور شعارنا. هل هذا ممكن؟",
          locale: "ar",
          status: "new",
        },
      ]);
  }

  // Demo accounts never receive mail: their queued notices are closed as suppressed,
  // exactly what the staging allow-list would do, so the queue holds only real testers.
  await db
    .update(emailOutbox)
    .set({ status: "suppressed" })
    .where(
      and(
        eq(emailOutbox.status, "queued"),
        or(
          like(emailOutbox.toAddress, "%@example.test"),
          like(emailOutbox.toAddress, "%.example.com"),
        ),
      ),
    );

  return { events: built.length, registered, checkedIn };
}
