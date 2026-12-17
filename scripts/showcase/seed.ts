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
import { buildEventDays } from "@/features/events/lib/days";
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
import { CITY_NAMES, FILLER_TEMPLATES, FIRST_NAMES, LAST_NAMES } from "./people";

/** One tester's own accounts (Gmail aliases), given on the command line, never committed. */
export type TesterEmails = { admin: string; organizer: string; agent: string; participant: string };

/** Names per tester group, so admin lists tell the groups apart. */
const TESTER_NAMES = [
  {
    admin: "Aminetou",
    organizer: "Mariem Ahmed",
    agent: "Cheikh Sy",
    participant: "Mohamed Lemine",
  },
  {
    admin: "Vatimetou",
    organizer: "Ahmed Salem",
    agent: "Oumar Ba",
    participant: "Khadijetou Sidi",
  },
  {
    admin: "Lalla",
    organizer: "Aïcha Diallo",
    agent: "Sidi Brahim",
    participant: "Yacoub Mohamed",
  },
  {
    admin: "Zeinabou",
    organizer: "Moussa Kane",
    agent: "Ely Cheikh",
    participant: "Fatimetou Ahmed",
  },
] as const;

/** Each tester organizer's event running this week: QR active, the scan agents' door. */
const TESTER_LIVE_EVENT = ["rythmes", "startupweb", "livre", "salonagri"] as const;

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

/** Uploads the covers and logos once to the preview folders; existing assets are kept. */
export async function uploadShowcaseMedia(credentials: CloudinaryCredentials) {
  const covers = new Set(SHOWCASE_EVENTS.map((e) => e.cover));
  for (const template of FILLER_TEMPLATES) covers.add(template.cover);
  const jobs = [
    ...[...covers].map((name) => ({
      name,
      kind: "event_cover" as const,
      file: `covers/${name}.jpg`,
    })),
    ...SHOWCASE_ORGANIZERS.map((o) => ({
      name: o.key,
      kind: "organizer_logo" as const,
      file: `logos/${o.key}.png`,
    })),
  ];
  let uploaded = 0;
  for (const job of jobs) {
    const folder = mediaFolder("preview", job.kind);
    const id = `showcase-${job.name}`;
    if (await getAsset(credentials, `${folder}/${id}`, "upload")) continue;
    const type = job.file.endsWith(".png") ? "image/png" : "image/jpeg";
    const file = new Blob([await readFile(`${ASSETS}/${job.file}`)], { type });
    await uploadFixedAsset(credentials, file, {
      asset_folder: folder,
      public_id: id,
      upload_preset: MEDIA_KIND_RULES[job.kind].preset,
    });
    uploaded += 1;
  }
  return { total: jobs.length, uploaded };
}

const coverId = (name: string) => `${mediaFolder("preview", "event_cover")}/showcase-${name}`;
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

function testerPeople(emails: TesterEmails, group: number): Person[] {
  const base = { city: "nouakchott", locale: "fr" as const, birthDate: "1995-04-12" };
  const names = TESTER_NAMES[group % TESTER_NAMES.length] ?? TESTER_NAMES[0];
  const split = (full: string) => {
    const [firstName = full, ...rest] = full.split(" ");
    return { firstName, lastName: rest.join(" ") || "Admin" };
  };
  // Group 0 keeps +22236000001…4; group n uses +222360n0001…4.
  const phone = (n: number) => `+222360${group}000${n}`;
  return [
    { ...base, email: emails.admin, ...split(names.admin), role: "admin", phone: phone(1) },
    { ...base, email: emails.organizer, ...split(names.organizer), phone: phone(2) },
    { ...base, email: emails.agent, ...split(names.agent), phone: phone(3) },
    { ...base, email: emails.participant, ...split(names.participant), phone: phone(4) },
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

type Built = { key: string; id: string; spec: ShowcaseEvent; startsAt: Date };

/** Inserts one event with its translations and days; an existing slug is left unchanged. */
async function insertEvent(
  db: Database,
  spec: ShowcaseEvent,
  refs: { tax: Awaited<ReturnType<typeof taxonomy>>; orgs: Ids; owners: Ids; adminId: string },
  now: Date,
): Promise<Built> {
  const day = startOfDay(new TZDate(now, DEFAULT_TIME_ZONE));
  const startsAt = new Date(setHours(addDays(day, spec.offset), spec.startHour));
  const endsAt = new Date(setHours(addDays(day, spec.offset + spec.days - 1), spec.endHour));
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
    coverPublicId: coverId(spec.cover),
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
  const built = buildEventDays(startsAt, endsAt, DEFAULT_TIME_ZONE, []);
  if (!built.ok) throw new Error("Invalid example event days");
  const { days } = built;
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
  const orgs = SHOWCASE_ORGANIZERS.filter((o) => o.status === "approved" && o.tester !== 0);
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

/**
 * Seeds the showcase for one or more tester groups. Each group is one person's four
 * accounts; every group gets the same experience: its organizer owns an approved
 * organization (`tester` in the organizer list), its scan agent has a door to that
 * organization's live event and the live festival, and its participant has upcoming,
 * live, attended and cancelled registrations. The first group's admin reviews the seeds.
 */
export async function seedShowcase(db: Database, groups: TesterEmails[], now = new Date()) {
  if (process.env.APP_ENV !== "preview") throw new Error("The showcase seed runs on staging only");
  const first = groups[0];
  if (!first) throw new Error("At least one tester group is required");
  const tax = await taxonomy(db);
  // Database clock, as `email_outbox.created_at` uses: every email queued from here on is
  // the seed's own (cards, cancellations, capacity notices) and is never sent.
  const { rows: clock } = await db.execute<{ startedAt: string }>(
    sql`select clock_timestamp()::text as "startedAt"`,
  );
  const seedStartedAt = clock[0]?.startedAt;
  if (!seedStartedAt) throw new Error("The database clock did not answer");

  const testers = await upsertPeople(
    db,
    groups.flatMap((g, i) => testerPeople(g, i)),
    tax.cities,
  );
  const ids = (g: TesterEmails) => ({
    admin: need(testers, g.admin.toLowerCase()),
    organizer: need(testers, g.organizer.toLowerCase()),
    agent: need(testers, g.agent.toLowerCase()),
    participant: need(testers, g.participant.toLowerCase()),
  });
  const groupIds = groups.map(ids);
  const { admin: adminId, organizer: organizerId } = ids(first);

  const demo = demoPeople();
  const demoIds = await upsertPeople(db, demo, tax.cities);
  const demoList = demo.map((p) => need(demoIds, p.email));

  // Organizers: each tester group's organizer owns one; demo accounts own the others.
  const orgs: Ids = new Map();
  const owners: Ids = new Map();
  for (const [index, o] of SHOWCASE_ORGANIZERS.entries()) {
    const tester = o.tester === undefined ? undefined : groups[o.tester];
    const testerOrganizerId = o.tester === undefined ? undefined : groupIds[o.tester]?.organizer;
    const ownerId = testerOrganizerId ?? demoList[DEMO_USERS - 1 - index] ?? adminId;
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
        contactEmail: tester ? tester.organizer : `contact@${o.key}.example.com`,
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
  const specs = [...SHOWCASE_EVENTS, ...fillerEvents()];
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

  // Each tester participant: upcoming, live, past (attended) and cancelled cards.
  const sahelId = byKey.get("sahel26")?.id;
  for (const { participant: participantId } of sahelId && !seeded.has(sahelId) ? groupIds : []) {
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

  // Scan agents: the live festival, the next big one, and their own organizer's live
  // event (invited by the organizer who owns each event).
  for (const [group, g] of groups.entries()) {
    const keys = new Set(["rythmes", "sahel26", TESTER_LIVE_EVENT[group] ?? "rythmes"]);
    for (const key of keys) {
      const b = byKey.get(key);
      if (!b) continue;
      await db
        .insert(eventStaff)
        .values({
          eventId: b.id,
          email: g.agent.toLowerCase(),
          userId: need(testers, g.agent.toLowerCase()),
          role: "scan_agent",
          invitedBy: need(owners, b.spec.organizer ?? ""),
        })
        .onConflictDoNothing();
    }
  }

  // Sponsors writing to every event that seeks sponsors and belongs to a tester.
  const sponsored = built.filter(
    (b) =>
      b.spec.seekingSponsors &&
      SHOWCASE_ORGANIZERS.some((o) => o.key === b.spec.organizer && o.tester !== undefined),
  );
  for (const target of sponsored) {
    const has = await db
      .select({ id: sponsorInquiries.id })
      .from(sponsorInquiries)
      .where(eq(sponsorInquiries.eventId, target.id))
      .limit(1);
    if (!has.length)
      await db.insert(sponsorInquiries).values([
        {
          eventId: target.id,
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
          eventId: target.id,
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
          eventId: target.id,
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

  // The seed's own emails are never sent: testers would otherwise receive a card or a
  // cancellation for each seeded registration, flushed by their next action. Demo
  // accounts never receive mail either (rows from earlier seeds included), exactly what
  // the staging allow-list would do. Mail that testers trigger themselves still goes out.
  await db
    .update(emailOutbox)
    .set({ status: "suppressed" })
    .where(
      and(
        eq(emailOutbox.status, "queued"),
        or(
          sql`${emailOutbox.createdAt} >= ${seedStartedAt}::timestamptz`,
          like(emailOutbox.toAddress, "%@example.test"),
          like(emailOutbox.toAddress, "%.example.com"),
        ),
      ),
    );

  return { events: built.length, registered, checkedIn };
}
