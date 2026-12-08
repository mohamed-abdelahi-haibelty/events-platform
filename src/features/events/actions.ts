"use server";

import { and, eq } from "drizzle-orm";
import { headers } from "next/headers";

import type { Transaction } from "@/db";
import { events, eventTranslations } from "@/db/schema/events";
import { eventQuestions } from "@/db/schema/questions";
import { trackServer } from "@/lib/analytics/server";
import { writeAudit } from "@/lib/audit";
import { requireAdmin, requireEventAccess, requireOrganizerAccess } from "@/lib/authz";
import { invalidatePublicEvent } from "@/lib/cache/invalidate";
import { verifyUpload } from "@/lib/cloudinary/server";
import { EVENT_AUTHORING, LOCALES } from "@/lib/config";
import { AppError } from "@/lib/errors/app-error";
import { fail, ok } from "@/lib/errors/result";
import { createSafeAction } from "@/lib/safe-action";

import {
  allowDraft,
  eventTaxonomyChoice,
  listDays,
  loadCandidate,
  lockApprovedOrganizer,
  lockEvent,
  replaceDays,
  slugSuffix,
  type LockedEvent,
} from "./authoring";
import { buildEventDays } from "./lib/days";
import { parseMapLocation } from "./lib/map-location";
import { zonedInstant } from "./lib/local-time";
import { publishedChanges } from "./lib/published-edit";
import { saveQuestions } from "./questions";
import { PROFILE_FIELDS_BY_DEFAULT } from "./lib/default-questions";
import { generateEventSlug } from "./lib/slug";
import { submissionIssues } from "./lib/submission";
import { eventRange, saveEventDraftSchema, type SaveEventDraftInput } from "./schemas";

type StepInput = Exclude<SaveEventDraftInput, { step: "create" | "create_seeded" }>;

/** Statuses in which the organizer edits the event (published ones with extra rules). */
const EDITABLE = new Set(["draft", "rejected", "published"]);

async function createDraft(
  input: Extract<SaveEventDraftInput, { step: "create" }>,
  userId: string,
) {
  if (!(await allowDraft(input.organizerId))) return fail("RATE_LIMITED");
  const bounds = eventRange(input);
  if (!bounds) return fail("VALIDATION_FAILED");
  const built = buildEventDays(bounds.startsAt, bounds.endsAt, input.timezone, []);
  if (!built.ok) return fail("VALIDATION_FAILED");
  const { db } = await import("@/db");
  const slug = generateEventSlug(input.title, slugSuffix());
  const eventId = await db.transaction(async (tx) => {
    await lockApprovedOrganizer(tx, input.organizerId);
    const [created] = await tx
      .insert(events)
      .values({
        slug,
        organizerId: input.organizerId,
        createdBy: userId,
        status: "draft",
        contentLocale: input.contentLocale,
        timezone: input.timezone,
        ...bounds,
      })
      .returning({ id: events.id });
    if (!created) throw new Error("Event was not created");
    await tx
      .insert(eventTranslations)
      .values({ eventId: created.id, locale: input.contentLocale, title: input.title });
    await replaceDays(tx, created.id, built.days);
    // Organizers reach their participants by phone: it is shared unless they untick it.
    await tx.insert(eventQuestions).values(
      PROFILE_FIELDS_BY_DEFAULT.map((profileField, position) => ({
        eventId: created.id,
        position,
        kind: "profile" as const,
        profileField,
        isRequired: true,
      })),
    );
    return created.id;
  });
  trackServer((await headers()).get("dnt"), "event_draft_created", { duplicate: false });
  return ok({ eventId, savedAt: new Date().toISOString() });
}

/**
 * An administrator adds an event with no registered organizer: its source is required
 * from the start (the page states it). The seeding is audited with the draft.
 */
async function createSeededDraft(
  input: Extract<SaveEventDraftInput, { step: "create_seeded" }>,
  userId: string,
) {
  const bounds = eventRange(input);
  if (!bounds) return fail("VALIDATION_FAILED");
  const built = buildEventDays(bounds.startsAt, bounds.endsAt, input.timezone, []);
  if (!built.ok) return fail("VALIDATION_FAILED");
  const { db } = await import("@/db");
  const slug = generateEventSlug(input.title, slugSuffix());
  const eventId = await db.transaction(async (tx) => {
    const [created] = await tx
      .insert(events)
      .values({
        slug,
        organizerId: null,
        createdBy: userId,
        status: "draft",
        contentLocale: input.contentLocale,
        timezone: input.timezone,
        sourceLabel: input.sourceLabel,
        sourceUrl: input.sourceUrl,
        organizerName: input.organizerName,
        organizerWebsiteUrl: input.organizerWebsiteUrl,
        ...bounds,
      })
      .returning({ id: events.id });
    if (!created) throw new Error("Event was not created");
    await tx
      .insert(eventTranslations)
      .values({ eventId: created.id, locale: input.contentLocale, title: input.title });
    await replaceDays(tx, created.id, built.days);
    await writeAudit(tx, {
      actorId: userId,
      actorRole: "admin",
      action: "event.seeded",
      entityType: "event",
      entityId: created.id,
    });
    return created.id;
  });
  return ok({ eventId, savedAt: new Date().toISOString() });
}

async function saveBasics(
  tx: Transaction,
  event: LockedEvent,
  input: StepInput & { step: "basics" },
) {
  const domainId = await eventTaxonomyChoice(tx, "domain", input.domainId, event.domainId);
  const eventTypeId = await eventTaxonomyChoice(tx, "type", input.eventTypeId, event.eventTypeId);
  if (input.contentLocale !== event.contentLocale && !input.translations[event.contentLocale]) {
    // The text was written in another language than recorded: its saved row (with its
    // programme) moves to that language, unless a translation already holds it.
    const [taken] = await tx
      .select({ locale: eventTranslations.locale })
      .from(eventTranslations)
      .where(
        and(
          eq(eventTranslations.eventId, event.id),
          eq(eventTranslations.locale, input.contentLocale),
        ),
      )
      .limit(1);
    if (taken) throw new AppError("TRANSLATION_EXISTS");
    await tx
      .update(eventTranslations)
      .set({ locale: input.contentLocale })
      .where(
        and(
          eq(eventTranslations.eventId, event.id),
          eq(eventTranslations.locale, event.contentLocale),
        ),
      );
  }
  await tx
    .update(events)
    .set({
      contentLocale: input.contentLocale,
      domainId,
      eventTypeId,
    })
    .where(eq(events.id, event.id));
  for (const locale of LOCALES) {
    const text = input.translations[locale];
    // A language left out keeps its saved text (translations have their own step).
    if (!text) continue;
    if (text.title) {
      await tx
        .insert(eventTranslations)
        .values({ eventId: event.id, locale, ...text, title: text.title })
        .onConflictDoUpdate({
          target: [eventTranslations.eventId, eventTranslations.locale],
          set: { title: text.title, summary: text.summary, description: text.description },
        });
    } else {
      // An emptied optional translation is removed (the schema keeps the content one).
      await tx
        .delete(eventTranslations)
        .where(and(eq(eventTranslations.eventId, event.id), eq(eventTranslations.locale, locale)));
    }
  }
}

/** Opening and closing must stay inside what the database accepts for these dates. */
function assertWindow(
  window: { opensAt: Date | null; closesAt: Date | null },
  bounds: { startsAt: Date; endsAt: Date },
) {
  if (
    (window.closesAt && window.closesAt > bounds.endsAt) ||
    (window.opensAt && window.opensAt > (window.closesAt ?? bounds.startsAt))
  )
    throw new AppError("REGISTRATION_WINDOW_CONFLICT");
}

async function saveSchedule(
  tx: Transaction,
  event: LockedEvent,
  input: StepInput & { step: "schedule" },
  userId: string,
) {
  const bounds = eventRange(input);
  if (!bounds) throw new AppError("VALIDATION_FAILED");
  const built = buildEventDays(
    bounds.startsAt,
    bounds.endsAt,
    input.timezone,
    input.days,
    EVENT_AUTHORING.maxDays,
  );
  if (!built.ok) throw new AppError("VALIDATION_FAILED");
  assertWindow(
    { opensAt: event.registrationOpensAt, closesAt: event.registrationClosesAt },
    bounds,
  );
  const cityId = await eventTaxonomyChoice(tx, "city", input.cityId, event.cityId);
  const place = {
    cityId,
    venueName: input.venueName,
    venueAddress: input.venueAddress,
    ...mapPoint(input.mapLocation),
    isOnline: input.isOnline,
  };
  let recheck = false;
  let sensitive: ("dates" | "venue")[] = [];
  if (event.status === "published") {
    const before = { ...event, days: await listDays(tx, event.id) };
    const changes = publishedChanges(before, {
      ...before,
      ...bounds,
      ...place,
      timezone: input.timezone,
      days: built.days,
    });
    if (changes.sensitive.length && !input.confirmed) throw new AppError("CONFIRMATION_REQUIRED");
    sensitive = [...changes.sensitive];
    for (const change of changes.sensitive)
      await writeAudit(tx, {
        actorId: userId,
        actorRole: event.organizerId ? "user" : "admin",
        action: change === "dates" ? "event.dates_changed" : "event.venue_changed",
        entityType: "event",
        entityId: event.id,
      });
    // Moderators re-check an organizer's change; an administrator's own edit needs none.
    recheck = changes.sensitive.length > 0 && event.organizerId !== null;
  }
  await tx
    .update(events)
    .set({
      ...bounds,
      ...place,
      timezone: input.timezone,
      ...(recheck ? { recheckRequestedAt: new Date() } : {}),
    })
    .where(eq(events.id, event.id));
  await replaceDays(tx, event.id, built.days);
  if (!sensitive.length) return 0;
  // Registrants hear about a new date, time or venue (in-app list and push).
  const { notifyEventChanged } = await import("@/lib/push/event-notices");
  const notified = await notifyEventChanged(tx, {
    eventId: event.id,
    changes: sensitive,
    previousStartsAt: event.startsAt,
  });
  return notified.queued;
}

async function saveProgramme(
  tx: Transaction,
  event: LockedEvent,
  input: StepInput & { step: "programme" },
) {
  for (const locale of LOCALES) {
    const text = input.translations[locale];
    if (!text) continue;
    // Only languages that exist (created in the basics step) carry a programme.
    await tx
      .update(eventTranslations)
      .set({
        targetAudience: text.targetAudience,
        program: text.program.map(({ time, title, speaker, description }) => ({
          time,
          title,
          ...(speaker ? { speaker } : {}),
          ...(description ? { description } : {}),
        })),
      })
      .where(and(eq(eventTranslations.eventId, event.id), eq(eventTranslations.locale, locale)));
  }
}

/** The position typed or pasted in the schedule step (validated by the schema). */
function mapPoint(text: string) {
  const parsed = parseMapLocation(text);
  const point = parsed.ok ? parsed.point : null;
  return { latitude: point?.latitude ?? null, longitude: point?.longitude ?? null };
}

/** One translation: its text, audience and programme; removed once emptied. */
async function saveTranslation(
  tx: Transaction,
  event: LockedEvent,
  input: StepInput & { step: "translation" },
) {
  if (input.locale === event.contentLocale) throw new AppError("VALIDATION_FAILED");
  const where = and(
    eq(eventTranslations.eventId, event.id),
    eq(eventTranslations.locale, input.locale),
  );
  if (!input.title) {
    await tx.delete(eventTranslations).where(where);
    return;
  }
  const text = {
    title: input.title,
    summary: input.summary,
    description: input.description,
    targetAudience: input.targetAudience,
    program: input.program.map(({ time, title, speaker, description }) => ({
      time,
      title,
      ...(speaker ? { speaker } : {}),
      ...(description ? { description } : {}),
    })),
  };
  await tx
    .insert(eventTranslations)
    .values({ eventId: event.id, locale: input.locale, ...text })
    .onConflictDoUpdate({
      target: [eventTranslations.eventId, eventTranslations.locale],
      set: text,
    });
}

async function saveRegistration(
  tx: Transaction,
  event: LockedEvent,
  input: StepInput & { step: "registration" },
) {
  const at = (date: string | null, time: string | null) =>
    date && time ? zonedInstant(date, time, event.timezone) : null;
  const window = {
    opensAt: at(input.opensDate, input.opensTime),
    closesAt: at(input.closesDate, input.closesTime),
  };
  assertWindow(window, event);
  const capacity = input.entryType === "paid" || input.limitCapacity ? input.capacity : null;
  if (capacity !== null && capacity < event.registeredCount)
    throw new AppError("CAPACITY_BELOW_REGISTERED");
  await tx
    .update(events)
    .set({
      registrationOpensAt: window.opensAt,
      registrationClosesAt: window.closesAt,
      entryType: input.entryType,
      priceText: input.entryType === "paid" ? input.priceText : null,
      capacity,
      showRegisteredCount: input.showRegisteredCount,
    })
    .where(eq(events.id, event.id));
}

async function saveStep(input: StepInput, userId: string) {
  const { db } = await import("@/db");
  if (input.step === "media" && input.coverPublicId) {
    const [current] = await db
      .select({ cover: events.coverPublicId })
      .from(events)
      .where(eq(events.id, input.eventId))
      .limit(1);
    if (current?.cover !== input.coverPublicId) {
      const verified = await verifyUpload("event_cover", input.coverPublicId, userId);
      if (!verified.ok) return verified;
    }
  }
  let pushQueued = 0;
  const saved = await db.transaction(async (tx) => {
    const event = await lockEvent(tx, input.eventId);
    if (!EDITABLE.has(event.status)) throw new AppError("EVENT_NOT_EDITABLE");
    // Events added by the platform (no organizer) are edited by administrators only:
    // the guard's requireEventAccess allows nobody else.
    if (event.organizerId) await lockApprovedOrganizer(tx, event.organizerId);
    switch (input.step) {
      case "basics":
        await saveBasics(tx, event, input);
        break;
      case "schedule":
        pushQueued = await saveSchedule(tx, event, input, userId);
        break;
      case "programme":
        await saveProgramme(tx, event, input);
        break;
      case "registration":
        await saveRegistration(tx, event, input);
        break;
      case "media":
        await tx
          .update(events)
          .set({ coverPublicId: input.coverPublicId, websiteUrl: input.websiteUrl })
          .where(eq(events.id, event.id));
        break;
      case "sponsors":
        await tx
          .update(events)
          .set({
            seekingSponsors: input.seekingSponsors,
            sponsorContactName: input.sponsorContactName,
            sponsorContactEmail: input.sponsorContactEmail,
          })
          .where(eq(events.id, event.id));
        break;
      case "questions":
        await saveQuestions(tx, event, input);
        break;
      case "translation":
        await saveTranslation(tx, event, input);
        break;
      default: {
        const unknown: never = input;
        throw new Error(`Unknown step ${String(unknown)}`);
      }
    }
    // A published event stays complete; its start may already be past.
    if (event.status === "published") {
      const issues = submissionIssues(await loadCandidate(tx, event.id), new Date()).filter(
        (issue) => issue !== "starts_in_past",
      );
      if (issues.length) throw new AppError("EVENT_INCOMPLETE");
    }
    return event;
  });
  if (saved.status === "published") invalidatePublicEvent(saved);
  if (pushQueued > 0) (await import("@/lib/email/kick")).kickOutbox();
  return ok({ eventId: saved.id, savedAt: new Date().toISOString() });
}

/**
 * The editor's save (autosave and explicit). The first save creates the draft with
 * its title and dates; each later one saves one step. Drafts may be incomplete but
 * never break a database constraint; a published event's edits keep it complete.
 */
export const saveEventDraftAction = createSafeAction({
  name: "events.saveDraft",
  schema: saveEventDraftSchema,
  guard: (input) =>
    input.step === "create"
      ? requireOrganizerAccess(input.organizerId)
      : input.step === "create_seeded"
        ? requireAdmin()
        : requireEventAccess(input.eventId, "manage"),
  async handler(input, { userId }) {
    if (!userId) return fail("UNAUTHENTICATED");
    if (input.step === "create") return createDraft(input, userId);
    if (input.step === "create_seeded") return createSeededDraft(input, userId);
    return saveStep(input, userId);
  },
});
