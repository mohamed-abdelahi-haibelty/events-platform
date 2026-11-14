import "server-only";
import { and, eq } from "drizzle-orm";
import { cacheLife, cacheTag } from "next/cache";
import { organizers } from "@/db/schema/organizers";
import { requireUser } from "@/lib/authz";
import { organizerSlugTag, organizerTag } from "@/lib/cache/tags";
import { AppError } from "@/lib/errors/app-error";

/** Own application/status read, including non-approved applications. Never shared-cache it. */
export async function getOrganizerForUser() {
  const actor = await requireUser();
  if (!actor.ok) throw new AppError(actor.code);
  const { db } = await import("@/db");
  const [organizer] = await db
    .select({
      id: organizers.id,
      name: organizers.name,
      slug: organizers.slug,
      status: organizers.status,
      logoPublicId: organizers.logoPublicId,
      description: organizers.description,
      websiteUrl: organizers.websiteUrl,
      contactName: organizers.contactName,
      contactEmail: organizers.contactEmail,
      contactPhone: organizers.contactPhone,
      decisionReason: organizers.decisionReason,
      reviewedAt: organizers.reviewedAt,
    })
    .from(organizers)
    .where(eq(organizers.ownerUserId, actor.value.userId))
    .limit(1);
  return organizer ?? null;
}

/**
 * An approved organizer's public profile; `null` for any other status (the page
 * answers 404). Only public fields: never the owner, review data or contact name.
 */
export async function getPublicOrganizerBySlug(slug: string) {
  "use cache";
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
