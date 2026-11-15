import "server-only";

import { eq } from "drizzle-orm";
import { z } from "zod";

import { organizerDocuments } from "@/db/schema/organizers";
import { writeAudit } from "@/lib/audit";
import { requireAdmin } from "@/lib/authz";
import { signedPrivateUrl } from "@/lib/cloudinary/server";
import { ADMIN } from "@/lib/config";
import { fail, ok } from "@/lib/errors/result";

/**
 * Opens one supporting document for an administrator: authorizes, records the view in
 * the audit log, and returns a signed link valid for `ADMIN.documentLinkSeconds`.
 */
export async function openOrganizerDocument(documentId: string) {
  const actor = await requireAdmin();
  if (!actor.ok) return actor;
  if (!z.uuid().safeParse(documentId).success) return fail("NOT_FOUND");
  const { db } = await import("@/db");
  const [document] = await db
    .select({
      id: organizerDocuments.id,
      organizerId: organizerDocuments.organizerId,
      publicId: organizerDocuments.assetPublicId,
      format: organizerDocuments.format,
    })
    .from(organizerDocuments)
    .where(eq(organizerDocuments.id, documentId))
    .limit(1);
  if (!document) return fail("NOT_FOUND");
  const url = signedPrivateUrl(document.publicId, document.format, ADMIN.documentLinkSeconds);
  await db.transaction((tx) =>
    writeAudit(tx, {
      actorId: actor.value.userId,
      actorRole: "admin",
      action: "organizer_document.viewed",
      entityType: "organizer_document",
      entityId: document.id,
      metadata: { relatedId: document.organizerId },
    }),
  );
  return ok(url);
}
