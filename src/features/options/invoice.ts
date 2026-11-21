import "server-only";

import { eq } from "drizzle-orm";
import { z } from "zod";

import { optionRequests } from "@/db/schema/options";
import { writeAudit } from "@/lib/audit";
import { getSession, requireEventAccess } from "@/lib/authz";
import { signedPrivateUrl } from "@/lib/cloudinary/server";
import { ADMIN } from "@/lib/config";
import { fail, ok } from "@/lib/errors/result";

/**
 * Opens an option's invoice file for an administrator or the organizer of that event:
 * authorizes, records the view in the audit log, and returns a signed link valid for
 * `ADMIN.documentLinkSeconds`. Anyone else gets "not found".
 */
export async function openOptionInvoice(requestId: string) {
  const session = await getSession();
  if (!session.ok) return session;
  if (!z.uuid().safeParse(requestId).success) return fail("NOT_FOUND");
  const { db } = await import("@/db");
  const [request] = await db
    .select({
      id: optionRequests.id,
      eventId: optionRequests.eventId,
      publicId: optionRequests.invoicePublicId,
      format: optionRequests.invoiceFormat,
    })
    .from(optionRequests)
    .where(eq(optionRequests.id, requestId))
    .limit(1);
  if (!request?.publicId || !request.format) return fail("NOT_FOUND");
  const isAdmin = session.value.role === "admin";
  if (!isAdmin) {
    const access = await requireEventAccess(request.eventId, "manage");
    if (!access.ok || access.value.organizerId === null) return fail("NOT_FOUND");
  }
  const url = signedPrivateUrl(request.publicId, request.format, ADMIN.documentLinkSeconds);
  await db.transaction((tx) =>
    writeAudit(tx, {
      actorId: session.value.userId,
      actorRole: isAdmin ? "admin" : "user",
      action: "option_invoice.viewed",
      entityType: "option_request",
      entityId: request.id,
      metadata: { relatedId: request.eventId },
    }),
  );
  return ok(url);
}
