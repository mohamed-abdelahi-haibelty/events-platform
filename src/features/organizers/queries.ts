import "server-only";
import { and, asc, desc, eq } from "drizzle-orm";
import { cacheLife, cacheTag } from "next/cache";
import { cache } from "react";
import { organizerDocuments, organizerNameRequests, organizers } from "@/db/schema/organizers";
import { requireUser } from "@/lib/authz";
import { organizerSlugTag, organizerTag } from "@/lib/cache/tags";
import { ORGANIZER } from "@/lib/config";
import { AppError } from "@/lib/errors/app-error";

/**
 * Own application/status read, including non-approved applications. Memoised for one
 * request only (the workspace navigation and page share it); never shared-cache it.
 */
export const getOrganizerForUser = cache(async () => {
  const actor = await requireUser();
  if (!actor.ok) throw new AppError(actor.code);
  const { db } = await import("@/db");
  const [organizer] = await db
    .select({
      id: organizers.id,
      name: organizers.name,
      slug: organizers.slug,
      status: organizers.status,
      organizationType: organizers.organizationType,
      cityId: organizers.cityId,
      logoPublicId: organizers.logoPublicId,
      description: organizers.description,
      websiteUrl: organizers.websiteUrl,
      contactName: organizers.contactName,
      contactEmail: organizers.contactEmail,
      contactPhone: organizers.contactPhone,
      decisionReason: organizers.decisionReason,
      reviewedAt: organizers.reviewedAt,
      createdAt: organizers.createdAt,
      updatedAt: organizers.updatedAt,
    })
    .from(organizers)
    .where(eq(organizers.ownerUserId, actor.value.userId))
    .limit(1);
  return organizer ?? null;
});

/**
 * Document IDs of the caller's own application (to keep them when resubmitting).
 * IDs only: a document is opened only through an authorized, signed link.
 */
export async function listOwnApplicationDocuments() {
  const actor = await requireUser();
  if (!actor.ok) throw new AppError(actor.code);
  const { db } = await import("@/db");
  const rows = await db
    .select({ publicId: organizerDocuments.assetPublicId, format: organizerDocuments.format })
    .from(organizerDocuments)
    .innerJoin(organizers, eq(organizers.id, organizerDocuments.organizerId))
    .where(eq(organizers.ownerUserId, actor.value.userId))
    .orderBy(asc(organizerDocuments.createdAt), asc(organizerDocuments.id))
    .limit(ORGANIZER.maxDocuments);
  return rows;
}

/**
 * An approved organizer's public profile; `null` for any other status (the page
 * answers 404). Only public fields: never the owner, review data or contact name.
 */
export async function getPublicOrganizerBySlug(slug: string) {
  "use cache: remote";
  cacheTag(organizerSlugTag(slug));
  cacheLife("max");
  const { db } = await import("@/db");
  const [organizer] = await db
    .select({
      id: organizers.id,
      name: organizers.name,
      slug: organizers.slug,
      logoPublicId: organizers.logoPublicId,
      description: organizers.description,
      organizationType: organizers.organizationType,
      cityId: organizers.cityId,
      websiteUrl: organizers.websiteUrl,
      contactEmail: organizers.contactEmail,
      contactPhone: organizers.contactPhone,
    })
    .from(organizers)
    .where(and(eq(organizers.slug, slug), eq(organizers.status, "approved")))
    .limit(1);
  if (!organizer) return null;
  cacheTag(organizerTag(organizer.id));
  return organizer;
}

/**
 * The caller's latest name change request, when it still matters: waiting, or refused
 * (with the reason) until the next one. Null otherwise. Uncached: private.
 */
export async function getOwnNameRequest() {
  const actor = await requireUser();
  if (!actor.ok) throw new AppError(actor.code);
  const { db } = await import("@/db");
  const [request] = await db
    .select({
      name: organizerNameRequests.name,
      status: organizerNameRequests.status,
      decisionReason: organizerNameRequests.decisionReason,
    })
    .from(organizerNameRequests)
    .innerJoin(organizers, eq(organizers.id, organizerNameRequests.organizerId))
    .where(eq(organizers.ownerUserId, actor.value.userId))
    .orderBy(desc(organizerNameRequests.createdAt), desc(organizerNameRequests.id))
    .limit(1);
  return request && request.status !== "approved" ? request : null;
}
