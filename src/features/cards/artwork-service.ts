import "server-only";

import { and, eq, inArray, isNull, or } from "drizzle-orm";

import type { Database, Transaction } from "@/db";
import { user } from "@/db/schema/auth";
import { cardArtworkSubmissions } from "@/db/schema/card-artwork-submissions";
import { cardTemplates } from "@/db/schema/card-templates";
import { events } from "@/db/schema/events";
import { organizers } from "@/db/schema/organizers";
import { writeAudit } from "@/lib/audit";
import { checkCardArtwork, type ArtworkError } from "@/lib/cards/artwork";
import { artworkPlateSchema, type ArtworkPlateDesign } from "@/lib/cards/design";
import type { Locale } from "@/lib/config";
import type { ExpectedErrorCode } from "@/lib/errors/codes";
import { AppError } from "@/lib/errors/app-error";
import type { Result } from "@/lib/errors/result";
import { enqueue } from "@/lib/email/outbox";

import type { SubmitCardArtworkInput } from "./artwork-schemas";
import { titleIn } from "./queries";
import { OPEN_SUBMISSION } from "./artwork-lifecycle";
import { lockCardEvent } from "./review-service";

type Verified = { publicId: string; format: string; bytes: number; width: number; height: number };
export type ArtworkDeps = {
  verify: (kind: "card_artwork" | "organizer_logo", publicId: string) => Promise<Result<Verified>>;
  now?: () => Date;
};

const ERROR_CODES: Record<ArtworkError, ExpectedErrorCode> = {
  wrong_type: "FILE_TYPE_NOT_ALLOWED",
  too_large: "FILE_TOO_LARGE",
  wrong_size: "VALIDATION_FAILED",
};

/** Checks the stored file again from Cloudinary's metadata: the browser is never trusted. */
async function checkStoredArtwork(publicId: string, deps: ArtworkDeps) {
  const verified = await deps.verify("card_artwork", publicId);
  if (!verified.ok) throw new AppError(verified.code);
  const result = checkCardArtwork(verified.value);
  const [first] = result.errors;
  if (first) throw new AppError(ERROR_CODES[first]);
  return { file: verified.value, result };
}

async function lockOpen(tx: Transaction, eventId: string) {
  const [row] = await tx
    .select({
      id: cardArtworkSubmissions.id,
      status: cardArtworkSubmissions.status,
      kind: cardArtworkSubmissions.kind,
    })
    .from(cardArtworkSubmissions)
    .where(
      and(
        eq(cardArtworkSubmissions.eventId, eventId),
        inArray(cardArtworkSubmissions.status, [...OPEN_SUBMISSION]),
      ),
    )
    .limit(1)
    .for("update");
  return row ?? null;
}

/** At most one admin email per administrator per UTC day, low priority. */
async function notifyAdmins(tx: Transaction, eventId: string, now: Date) {
  const admins = await tx
    .select({ id: user.id, email: user.email, locale: user.locale })
    .from(user)
    .where(and(eq(user.role, "admin"), or(isNull(user.banned), eq(user.banned, false))))
    .limit(20);
  const day = now.toISOString().slice(0, 10);
  for (const admin of admins) {
    const [content] = await tx
      .select({ title: titleIn(admin.locale) })
      .from(events)
      .where(eq(events.id, eventId))
      .limit(1);
    if (!content?.title) continue;
    await enqueue(
      tx,
      "card-artwork-submitted",
      admin.email,
      { eventTitle: content.title },
      {
        locale: admin.locale,
        priority: "bulk",
        dedupeKey: `card-artwork-submitted:${admin.id}:${day}`,
      },
    );
  }
}

/**
 * Sends (or, while still `submitted`, replaces) the event's card design. Only the event
 * owner, only while the custom-card option is active. A replaced or withdrawn file is
 * no longer referenced and the daily media cleanup deletes it.
 */
export async function submitCardArtwork(
  db: Database,
  input: SubmitCardArtworkInput,
  ownerId: string,
  deps: ArtworkDeps,
) {
  const now = deps.now?.() ?? new Date();
  let values: Partial<typeof cardArtworkSubmissions.$inferInsert>;
  if (input.kind === "artwork") {
    const { file, result } = await checkStoredArtwork(input.artworkPublicId, deps);
    const freeLine = input.fields.freeLine?.trim();
    const config = artworkPlateSchema.safeParse({
      version: 2,
      layout: "artwork_plate",
      kind: "custom",
      showAgencyLogo: false,
      orientation: result.orientation,
      artworkPublicId: file.publicId,
      plate: input.plate,
      fields: { dateTime: input.fields.dateTime, ...(freeLine ? { freeLine } : {}) },
      qrSizeMm: input.qrSizeMm,
    } satisfies ArtworkPlateDesign);
    if (!config.success) throw new AppError("VALIDATION_FAILED");
    values = {
      kind: "artwork",
      artworkPublicId: file.publicId,
      width: file.width,
      height: file.height,
      bytes: file.bytes,
      format: file.format,
      checkResult: { errors: result.errors, warnings: result.warnings },
      confirmations: { ...input.confirmations, at: now.toISOString() },
      proposedConfig: config.data,
      brief: null,
    };
  } else {
    if (input.logoPublicId) {
      const logo = await deps.verify("organizer_logo", input.logoPublicId);
      if (!logo.ok) throw new AppError(logo.code);
    }
    values = {
      kind: "brief",
      artworkPublicId: null,
      width: null,
      height: null,
      bytes: null,
      format: null,
      checkResult: null,
      confirmations: null,
      proposedConfig: null,
      brief: { logoPublicId: input.logoPublicId, colors: input.colors, note: input.note },
    };
  }

  return db.transaction(async (tx) => {
    const event = await lockCardEvent(tx, input.eventId, ownerId);
    const open = await lockOpen(tx, event.id);
    if (open && open.status !== "submitted") throw new AppError("INVALID_TRANSITION");
    let submissionId: string;
    if (open) {
      await tx
        .update(cardArtworkSubmissions)
        .set(values)
        .where(eq(cardArtworkSubmissions.id, open.id));
      submissionId = open.id;
    } else {
      const [created] = await tx
        .insert(cardArtworkSubmissions)
        .values({
          ...values,
          kind: input.kind,
          eventId: event.id,
          organizerId: event.organizerId,
          createdBy: ownerId,
        })
        .returning({ id: cardArtworkSubmissions.id });
      if (!created) throw new Error("Submission insert returned no row");
      submissionId = created.id;
      await notifyAdmins(tx, event.id, now);
    }
    await writeAudit(tx, {
      actorId: ownerId,
      actorRole: "user",
      action: open ? "card_artwork.replaced" : "card_artwork.submitted",
      entityType: "card_artwork_submission",
      entityId: submissionId,
      metadata: { relatedId: event.id },
    });
    return { submissionId, emailed: !open };
  });
}

/** The organizer withdraws the open submission (submitted or in progress). */
export async function withdrawCardArtwork(db: Database, eventId: string, ownerId: string) {
  return db.transaction(async (tx) => {
    const event = await lockCardEvent(tx, eventId, ownerId);
    const open = await lockOpen(tx, event.id);
    if (!open) throw new AppError("INVALID_TRANSITION");
    await tx
      .update(cardArtworkSubmissions)
      .set({ status: "withdrawn" })
      .where(eq(cardArtworkSubmissions.id, open.id));
    await writeAudit(tx, {
      actorId: ownerId,
      actorRole: "user",
      action: "card_artwork.withdrawn",
      entityType: "card_artwork_submission",
      entityId: open.id,
      metadata: { relatedId: event.id },
    });
  });
}

/**
 * "Create the template from this artwork": a draft custom template prefilled with the
 * proposed design, linked to the submission (now in progress). The rest is the normal
 * review: the administrator sends it to the organizer, who approves it.
 */
export async function createTemplateFromArtwork(
  db: Database,
  submissionId: string,
  adminId: string,
  locale: Locale,
) {
  return db.transaction(async (tx) => {
    const [submission] = await tx
      .select({
        eventId: cardArtworkSubmissions.eventId,
        status: cardArtworkSubmissions.status,
        kind: cardArtworkSubmissions.kind,
        config: cardArtworkSubmissions.proposedConfig,
      })
      .from(cardArtworkSubmissions)
      .where(eq(cardArtworkSubmissions.id, submissionId))
      .limit(1);
    if (!submission) throw new AppError("NOT_FOUND");
    // Same lock order as every card change: the event first, then the submission.
    const event = await lockCardEvent(tx, submission.eventId);
    const [locked] = await tx
      .select({ status: cardArtworkSubmissions.status })
      .from(cardArtworkSubmissions)
      .where(eq(cardArtworkSubmissions.id, submissionId))
      .limit(1)
      .for("update");
    const config = artworkPlateSchema.safeParse(submission.config);
    if (locked?.status !== "submitted" || submission.kind !== "artwork" || !config.success)
      throw new AppError("INVALID_TRANSITION");
    // "{event} · {organizer}": several drafts of one organizer stay apart in the list.
    const [names] = await tx
      .select({ title: titleIn(locale), organizer: organizers.name })
      .from(events)
      .innerJoin(organizers, eq(organizers.id, events.organizerId))
      .where(eq(events.id, event.id))
      .limit(1);
    const name = [names?.title, names?.organizer].filter(Boolean).join(" · ").slice(0, 100);
    const [template] = await tx
      .insert(cardTemplates)
      .values({
        kind: "custom",
        organizerId: event.organizerId,
        name: name || "—",
        config: config.data,
      })
      .returning({ id: cardTemplates.id });
    if (!template) throw new Error("Template insert returned no row");
    await tx
      .update(cardArtworkSubmissions)
      .set({ status: "in_progress", templateId: template.id })
      .where(eq(cardArtworkSubmissions.id, submissionId));
    await writeAudit(tx, {
      actorId: adminId,
      actorRole: "admin",
      action: "card_template.created_from_artwork",
      entityType: "card_template",
      entityId: template.id,
      metadata: { relatedId: submissionId },
    });
    return { templateId: template.id };
  });
}
