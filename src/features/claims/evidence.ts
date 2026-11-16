import "server-only";

import { eq } from "drizzle-orm";
import { z } from "zod";

import { eventClaims } from "@/db/schema/claims";
import { writeAudit } from "@/lib/audit";
import { requireAdmin } from "@/lib/authz";
import { signedPrivateUrl } from "@/lib/cloudinary/server";
import { ADMIN } from "@/lib/config";
import { fail, ok } from "@/lib/errors/result";

/**
 * Opens a claim's evidence for an administrator: authorizes, records the view in the
 * audit log, and returns a signed link valid for `ADMIN.documentLinkSeconds`.
 */
export async function openClaimEvidence(claimId: string) {
  const actor = await requireAdmin();
  if (!actor.ok) return actor;
  if (!z.uuid().safeParse(claimId).success) return fail("NOT_FOUND");
  const { db } = await import("@/db");
  const [claim] = await db
    .select({
      id: eventClaims.id,
      eventId: eventClaims.eventId,
      publicId: eventClaims.evidencePublicId,
      format: eventClaims.evidenceFormat,
    })
    .from(eventClaims)
    .where(eq(eventClaims.id, claimId))
    .limit(1);
  if (!claim?.publicId || !claim.format) return fail("NOT_FOUND");
  const url = signedPrivateUrl(claim.publicId, claim.format, ADMIN.documentLinkSeconds);
  await db.transaction((tx) =>
    writeAudit(tx, {
      actorId: actor.value.userId,
      actorRole: "admin",
      action: "claim_evidence.viewed",
      entityType: "event_claim",
      entityId: claim.id,
      metadata: { relatedId: claim.eventId },
    }),
  );
  return ok(url);
}
