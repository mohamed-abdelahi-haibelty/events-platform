import "server-only";
import { eq } from "drizzle-orm";
import { organizers } from "@/db/schema/organizers";
import { requireUser } from "@/lib/authz";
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
