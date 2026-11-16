"use server";

import { eq } from "drizzle-orm";

import { events } from "@/db/schema/events";
import { writeAudit } from "@/lib/audit";
import { requireAdmin } from "@/lib/authz";
import { invalidatePublicEvent } from "@/lib/cache/invalidate";
import { AppError } from "@/lib/errors/app-error";
import { fail, ok } from "@/lib/errors/result";
import { createSafeAction } from "@/lib/safe-action";

import { loadCandidate, lockEvent, submissionSlug } from "./authoring";
import { eventButtonSchema } from "./button-schemas";
import { storedCtaSettings } from "./lib/cta-settings";
import { canTransitionEvent } from "./lib/status";
import { submissionIssues } from "./lib/submission";
import { eventIdSchema, seededDetailsSchema } from "./schemas";

const PUBLIC = new Set(["published", "cancelled"]);

/** Locks an event added by the platform; an organizer's event is refused. */
async function lockSeeded(tx: Parameters<typeof lockEvent>[0], eventId: string) {
  const event = await lockEvent(tx, eventId);
  if (event.organizerId) throw new AppError("FORBIDDEN");
  return event;
}

/** The source line and the unregistered organizer's name and website of an added event. */
export const saveSeededDetailsAction = createSafeAction({
  name: "events.saveSeededDetails",
  schema: seededDetailsSchema,
  guard: requireAdmin,
  async handler(input) {
    const { db } = await import("@/db");
    const event = await db.transaction(async (tx) => {
      const locked = await lockSeeded(tx, input.eventId);
      await tx
        .update(events)
        .set({
          sourceLabel: input.sourceLabel,
          sourceUrl: input.sourceUrl,
          organizerName: input.organizerName,
          organizerWebsiteUrl: input.organizerWebsiteUrl,
        })
        .where(eq(events.id, locked.id));
      return locked;
    });
    if (PUBLIC.has(event.status)) invalidatePublicEvent(event);
    return ok({ eventId: event.id, savedAt: new Date().toISOString() });
  },
});

/**
 * An administrator publishes an added event directly (draft → published, no moderation
 * queue): it must be complete, like an organizer's submission. Audited.
 */
export const publishSeededEventAction = createSafeAction({
  name: "events.publishSeeded",
  schema: eventIdSchema,
  guard: requireAdmin,
  async handler({ eventId }, { userId }) {
    if (!userId) return fail("UNAUTHENTICATED");
    const { db } = await import("@/db");
    const published = await db.transaction(async (tx) => {
      const event = await lockSeeded(tx, eventId);
      if (!canTransitionEvent(event.status, "published", "admin", true))
        throw new AppError("INVALID_TRANSITION");
      const candidate = await loadCandidate(tx, eventId);
      const title = candidate.translations.find(
        (entry) => entry.locale === candidate.contentLocale,
      )?.title;
      if (!title || submissionIssues(candidate, new Date()).length)
        throw new AppError("EVENT_INCOMPLETE");
      // The trigger sets `published_at` once and freezes the slug from then on.
      const slug = submissionSlug(event, title);
      await tx
        .update(events)
        .set({ status: "published", moderationReason: null, slug })
        .where(eq(events.id, eventId));
      await writeAudit(tx, {
        actorId: userId,
        actorRole: "admin",
        action: "event.published",
        entityType: "event",
        entityId: eventId,
      });
      return { id: eventId, slug };
    });
    invalidatePublicEvent(published);
    return ok({ eventId, status: "published" as const });
  },
});

/**
 * The event page's main button, on any event: register on the platform, visit a
 * website, contact the organizer, or no button. Each change is audited (from → to).
 */
export const setEventButtonAction = createSafeAction({
  name: "events.setButton",
  schema: eventButtonSchema,
  guard: requireAdmin,
  async handler(input, { userId }) {
    if (!userId) return fail("UNAUTHENTICATED");
    const { db } = await import("@/db");
    const settings = storedCtaSettings(input);
    const event = await db.transaction(async (tx) => {
      const locked = await lockEvent(tx, input.eventId);
      await tx.update(events).set(settings).where(eq(events.id, locked.id));
      await writeAudit(tx, {
        actorId: userId,
        actorRole: "admin",
        action: "event.button_changed",
        entityType: "event",
        entityId: locked.id,
        metadata: { from: locked.ctaMode, to: settings.ctaMode },
      });
      return locked;
    });
    if (PUBLIC.has(event.status)) invalidatePublicEvent(event);
    return ok({ eventId: event.id, ctaMode: settings.ctaMode });
  },
});
