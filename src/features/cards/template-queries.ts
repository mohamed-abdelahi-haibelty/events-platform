import "server-only";

import { and, asc, desc, eq, exists, lt, ne, sql } from "drizzle-orm";

import { alias } from "drizzle-orm/pg-core";

import { cardTemplateResends } from "@/db/schema/card-template-resends";
import { cardTemplateReviews } from "@/db/schema/card-template-reviews";
import { cardTemplates } from "@/db/schema/card-templates";
import { events } from "@/db/schema/events";
import { organizers } from "@/db/schema/organizers";
import { cities, eventTypes } from "@/db/schema/taxonomy";
import { requireAdmin, requireEventAccess } from "@/lib/authz";
import { CARD_DESIGN, type Locale } from "@/lib/config";
import { nameColumns, nameOf, titleIn } from "./queries";
import { cardDesignSchema, customDesignSchema, resolveCardTemplate } from "./lib/template";

/** The shared standard card and the newest custom designs, with an ID cursor. */
export async function listCardTemplates(after?: string) {
  const actor = await requireAdmin();
  if (!actor.ok) return actor;
  const { db } = await import("@/db");
  const summary = {
    id: cardTemplates.id,
    name: cardTemplates.name,
    kind: cardTemplates.kind,
    status: cardTemplates.status,
  };
  const [[standard], page] = await Promise.all([
    db
      .select({ ...summary, config: cardTemplates.config })
      .from(cardTemplates)
      .where(eq(cardTemplates.kind, "standard"))
      .limit(1),
    db
      .select(summary)
      .from(cardTemplates)
      .where(and(eq(cardTemplates.kind, "custom"), after ? lt(cardTemplates.id, after) : undefined))
      .orderBy(desc(cardTemplates.id))
      .limit(CARD_DESIGN.pageSize + 1),
  ]);
  const custom = page.slice(0, CARD_DESIGN.pageSize);
  return {
    ok: true as const,
    value: {
      standard: resolveCardTemplate(standard?.config, null),
      templates: standard ? [standard, ...custom] : custom,
      next: page.length > CARD_DESIGN.pageSize ? custom.at(-1)?.id : undefined,
    },
  };
}

export async function getAdminTemplate(id: string) {
  const actor = await requireAdmin();
  if (!actor.ok) return null;
  const { db } = await import("@/db");
  const [row] = await db
    .select({
      id: cardTemplates.id,
      name: cardTemplates.name,
      kind: cardTemplates.kind,
      status: cardTemplates.status,
      organizerId: cardTemplates.organizerId,
      organizerName: organizers.name,
      config: cardTemplates.config,
      review: {
        eventId: cardTemplateReviews.eventId,
        status: cardTemplateReviews.status,
        comment: cardTemplateReviews.comment,
      },
    })
    .from(cardTemplates)
    .leftJoin(organizers, eq(cardTemplates.organizerId, organizers.id))
    .leftJoin(cardTemplateReviews, eq(cardTemplateReviews.templateId, cardTemplates.id))
    .where(eq(cardTemplates.id, id))
    .limit(1);
  if (!row) return null;
  const design = (row.kind === "custom" ? customDesignSchema : cardDesignSchema).safeParse(
    row.config,
  ).data;
  return { ...row, config: design?.kind === row.kind ? design : null };
}

export async function listTemplateOrganizers() {
  const actor = await requireAdmin();
  if (!actor.ok) return [];
  const { db } = await import("@/db");
  return db
    .select({ value: organizers.id, label: organizers.name })
    .from(organizers)
    .where(
      and(
        eq(organizers.status, "approved"),
        exists(
          db
            .select({ id: events.id })
            .from(events)
            .where(
              and(
                eq(events.organizerId, organizers.id),
                eq(events.customCardEnabled, true),
                ne(events.status, "cancelled"),
              ),
            ),
        ),
      ),
    )
    .orderBy(asc(organizers.name), asc(organizers.id))
    .limit(100);
}

export async function listTemplateEvents(organizerId: string, locale: Locale) {
  const actor = await requireAdmin();
  if (!actor.ok) return [];
  const { db } = await import("@/db");
  const title = titleIn(locale);
  return db
    .select({ value: events.id, label: title, templateId: events.cardTemplateId })
    .from(events)
    .where(
      and(
        eq(events.organizerId, organizerId),
        eq(events.customCardEnabled, true),
        ne(events.status, "cancelled"),
      ),
    )
    .orderBy(title, asc(events.id))
    .limit(100);
}

const assigned = alias(cardTemplates, "assigned_card_template");

/** The event owner's preview. No registration or participant data is queried. */
export async function getOrganizerTemplateReview(eventId: string, locale: Locale) {
  const actor = await requireEventAccess(eventId, "manage");
  if (!actor.ok || !actor.value.organizerId) return null;
  const { db } = await import("@/db");
  const [row] = await db
    .select({
      title: titleIn(locale),
      slug: events.slug,
      startsAt: events.startsAt,
      endsAt: events.endsAt,
      timeZone: events.timezone,
      venueName: events.venueName,
      isOnline: events.isOnline,
      isFree: sql<boolean>`${events.entryType} = 'free'`,
      priceText: events.priceText,
      qrEnabled: events.qrEnabled,
      organizerName: organizers.name,
      logoPublicId: organizers.logoPublicId,
      city: nameColumns(cities),
      type: nameColumns(eventTypes),
      reviewId: cardTemplateReviews.id,
      reviewStatus: cardTemplateReviews.status,
      reviewComment: cardTemplateReviews.comment,
      draftConfig: cardTemplates.config,
      assignedConfig: assigned.config,
      resendRequestedAt: cardTemplateResends.requestedAt,
    })
    .from(events)
    .innerJoin(organizers, eq(organizers.id, events.organizerId))
    .leftJoin(cities, eq(cities.id, events.cityId))
    .leftJoin(eventTypes, eq(eventTypes.id, events.eventTypeId))
    .leftJoin(cardTemplateReviews, eq(cardTemplateReviews.eventId, events.id))
    .leftJoin(cardTemplateResends, eq(cardTemplateResends.eventId, events.id))
    .leftJoin(
      cardTemplates,
      and(
        eq(cardTemplates.id, cardTemplateReviews.templateId),
        eq(cardTemplates.organizerId, events.organizerId),
        eq(cardTemplates.kind, "custom"),
      ),
    )
    .leftJoin(
      assigned,
      and(
        eq(assigned.id, events.cardTemplateId),
        eq(assigned.organizerId, events.organizerId),
        eq(assigned.kind, "custom"),
        eq(assigned.status, "approved"),
      ),
    )
    .where(
      and(
        eq(events.id, eventId),
        eq(organizers.ownerUserId, actor.value.userId),
        eq(organizers.status, "approved"),
        eq(events.customCardEnabled, true),
        ne(events.status, "cancelled"),
      ),
    )
    .limit(1);
  if (!row) return null;
  const draft = customDesignSchema.safeParse(row.draftConfig).data;
  const live = customDesignSchema.safeParse(row.assignedConfig).data;
  return {
    qrEnabled: row.qrEnabled,
    organizer: { name: row.organizerName, logoPublicId: row.logoPublicId },
    event: {
      slug: row.slug,
      title: row.title,
      typeName: nameOf(row.type, locale),
      startsAt: row.startsAt,
      endsAt: row.endsAt,
      timeZone: row.timeZone,
      venue: [row.venueName, nameOf(row.city, locale)].filter(Boolean).join(", ") || null,
      isOnline: row.isOnline,
      isFree: row.isFree,
      priceText: row.priceText,
      coverPublicId: null,
    },
    review:
      row.reviewId && row.reviewStatus && draft?.kind === "custom"
        ? { id: row.reviewId, status: row.reviewStatus, comment: row.reviewComment, config: draft }
        : null,
    assigned: live?.kind === "custom" ? live : null,
    alreadyResent: row.resendRequestedAt !== null,
  };
}
