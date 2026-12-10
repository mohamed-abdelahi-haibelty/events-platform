"use server";

import { and, eq, isNull, notInArray } from "drizzle-orm";
import { updateTag } from "next/cache";
import { headers } from "next/headers";
import { randomBytes } from "node:crypto";

import type { Transaction } from "@/db";
import { user } from "@/db/schema/auth";
import { organizerDocuments, organizerNameRequests, organizers } from "@/db/schema/organizers";
import { cities } from "@/db/schema/taxonomy";
import { trackServer } from "@/lib/analytics/server";
import { writeAudit } from "@/lib/audit";
import { passesBotCheck } from "@/lib/auth/bot-check";
import { requireOrganizerAccess, requireUser } from "@/lib/authz";
import { organizerSlugTag, organizerTag, organizersListTag } from "@/lib/cache/tags";
import { verifyUpload } from "@/lib/cloudinary/server";
import { ORGANIZER } from "@/lib/config";
import { serverEnv } from "@/lib/env";
import { AppError } from "@/lib/errors/app-error";
import { fail, ok } from "@/lib/errors/result";
import { consumeRateLimit, rateLimitKey } from "@/lib/rate-limit";
import { createSafeAction } from "@/lib/safe-action";

import { generateOrganizerSlug } from "./lib/slug";
import { submissionKind } from "./lib/submission";
import {
  organizerApplicationSchema,
  organizerNameRequestSchema,
  organizerProfileSchema,
} from "./schemas";

async function consume(scope: string, subject: string, limit: number) {
  const secret = serverEnv.BETTER_AUTH_SECRET;
  if (!secret) throw new Error("BETTER_AUTH_SECRET is not set");
  const { db } = await import("@/db");
  return (await consumeRateLimit(db, rateLimitKey(scope, subject, secret), limit, 3600)).allowed;
}

/** Throws (rolling the transaction back) unless the city can be chosen today. */
async function assertActiveCity(tx: Transaction, cityId: string) {
  const [city] = await tx
    .select({ id: cities.id })
    .from(cities)
    .where(and(eq(cities.id, cityId), eq(cities.isActive, true), isNull(cities.mergedIntoId)))
    .limit(1)
    .for("share");
  if (!city) throw new AppError("VALIDATION_FAILED");
}

/** A free slug: the name's stem, or the stem with a random suffix when it is taken. */
async function freeSlug(tx: Transaction, name: string) {
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const slug = generateOrganizerSlug(
      name,
      attempt === 0 ? undefined : randomBytes(6).toString("hex").slice(0, 8),
    );
    const [taken] = await tx
      .select({ id: organizers.id })
      .from(organizers)
      .where(eq(organizers.slug, slug))
      .limit(1);
    if (!taken) return slug;
  }
  throw new Error("No free organizer slug");
}

export const submitOrganizerApplicationAction = createSafeAction({
  name: "organizers.submitApplication",
  schema: organizerApplicationSchema,
  guard: requireUser,
  async handler(input, { userId, locale }) {
    if (!userId) return fail("UNAUTHENTICATED");
    // Lazy: the outbox opens the database pool on import (builds have no database).
    const [{ db }, { enqueue }, { kickOutbox }] = await Promise.all([
      import("@/db"),
      import("@/lib/email/outbox"),
      import("@/lib/email/kick"),
    ]);
    const [applicant] = await db
      .select({ email: user.email, locale: user.locale, completed: user.profileCompletedAt })
      .from(user)
      .where(eq(user.id, userId))
      .limit(1);
    if (!applicant?.completed) return fail("FORBIDDEN");
    if (!(await consume("organizer-submit", userId, ORGANIZER.submissionsPerHour)))
      return fail("RATE_LIMITED");
    if (!(await passesBotCheck(input.turnstileToken, "organizer-application")))
      return fail("BOT_CHECK_FAILED");

    const [current] = await db
      .select({ id: organizers.id, status: organizers.status, logo: organizers.logoPublicId })
      .from(organizers)
      .where(eq(organizers.ownerUserId, userId))
      .limit(1);
    const kind = submissionKind(current?.status ?? null);
    if (!kind.ok) return kind;

    // Documents already attached to this (rejected) application were verified then.
    const attached = current
      ? await db
          .select({ id: organizerDocuments.assetPublicId, format: organizerDocuments.format })
          .from(organizerDocuments)
          .where(eq(organizerDocuments.organizerId, current.id))
          .limit(ORGANIZER.maxDocuments)
      : [];
    const attachedIds = new Set(attached.map((document) => document.id));
    const added: { id: string; format: string }[] = [];
    for (const publicId of input.documents.filter((id) => !attachedIds.has(id))) {
      const verified = await verifyUpload("private_document", publicId, userId);
      if (!verified.ok) return verified;
      added.push({ id: verified.value.publicId, format: verified.value.format });
    }
    if (input.logoPublicId && input.logoPublicId !== current?.logo) {
      const verified = await verifyUpload("organizer_logo", input.logoPublicId, userId);
      if (!verified.ok) return verified;
    }

    const { documents } = input;
    const profile = {
      name: input.name,
      organizationType: input.organizationType,
      description: input.description,
      websiteUrl: input.websiteUrl,
      contactEmail: input.contactEmail,
      contactPhone: input.contactPhone,
      cityId: input.cityId,
      logoPublicId: input.logoPublicId,
    };
    const organizerId = await db.transaction(async (tx) => {
      // Serialise submissions of one user: the owner row is the lock.
      await tx.select({ id: user.id }).from(user).where(eq(user.id, userId)).for("update");
      const [locked] = await tx
        .select({ id: organizers.id, status: organizers.status, name: organizers.name })
        .from(organizers)
        .where(eq(organizers.ownerUserId, userId))
        .limit(1)
        .for("update");
      const recheck = submissionKind(locked?.status ?? null);
      if (!recheck.ok || recheck.value !== kind.value || locked?.id !== current?.id)
        throw new AppError(recheck.ok ? "CONFLICT" : recheck.code);
      await assertActiveCity(tx, profile.cityId);

      let id: string;
      if (locked) {
        id = locked.id;
        await tx
          .update(organizers)
          .set({
            ...profile,
            // Never public while rejected: the address follows a changed name.
            ...(locked.name === profile.name ? {} : { slug: await freeSlug(tx, profile.name) }),
            status: "pending",
            decisionReason: null,
            reviewedBy: null,
            reviewedAt: null,
          })
          .where(eq(organizers.id, id));
        await tx
          .delete(organizerDocuments)
          .where(
            and(
              eq(organizerDocuments.organizerId, id),
              notInArray(organizerDocuments.assetPublicId, documents),
            ),
          );
      } else {
        const [created] = await tx
          .insert(organizers)
          .values({
            ...profile,
            ownerUserId: userId,
            slug: await freeSlug(tx, profile.name),
            status: "pending",
          })
          .returning({ id: organizers.id });
        if (!created) throw new Error("Organizer was not created");
        id = created.id;
      }
      if (added.length)
        await tx.insert(organizerDocuments).values(
          added.map((document) => ({
            organizerId: id,
            assetPublicId: document.id,
            format: document.format,
            uploadedBy: userId,
          })),
        );
      await writeAudit(tx, {
        actorId: userId,
        actorRole: "user",
        action:
          kind.value === "create"
            ? "organizer.application_submitted"
            : "organizer.application_resubmitted",
        entityType: "organizer",
        entityId: id,
        metadata: { count: documents.length },
      });
      await enqueue(
        tx,
        "organizer-application-received",
        applicant.email,
        { organizationName: profile.name },
        {
          locale: applicant.locale ?? locale,
          priority: "notice",
          dedupeKey: `organizer-application:${id}:${Date.now()}`,
        },
      );
      return id;
    });
    kickOutbox();
    trackServer((await headers()).get("dnt"), "organizer_application_submitted", {
      resubmission: kind.value === "resubmit",
    });
    return ok({ organizerId });
  },
});

/** Public profile of an approved organizer. A name change is audited. */
export const updateOrganizerProfileAction = createSafeAction({
  name: "organizers.updateProfile",
  schema: organizerProfileSchema,
  guard: ({ organizerId }) => requireOrganizerAccess(organizerId),
  async handler({ organizerId, ...profile }, { userId }) {
    if (!userId) return fail("UNAUTHENTICATED");
    if (!(await consume("organizer-profile", organizerId, ORGANIZER.profileSavesPerHour)))
      return fail("RATE_LIMITED");
    const { db } = await import("@/db");
    const [current] = await db
      .select({ logo: organizers.logoPublicId })
      .from(organizers)
      .where(eq(organizers.id, organizerId))
      .limit(1);
    if (!current) return fail("NOT_FOUND");
    if (profile.logoPublicId && profile.logoPublicId !== current.logo) {
      const verified = await verifyUpload("organizer_logo", profile.logoPublicId, userId);
      if (!verified.ok) return verified;
    }
    const slug = await db.transaction(async (tx) => {
      const [locked] = await tx
        .select({ slug: organizers.slug })
        .from(organizers)
        .where(and(eq(organizers.id, organizerId), eq(organizers.status, "approved")))
        .limit(1)
        .for("update");
      if (!locked) throw new AppError("ORGANIZER_NOT_APPROVED");
      await assertActiveCity(tx, profile.cityId);
      // The verified name is not part of the settings (see requestOrganizerNameChangeAction).
      await tx.update(organizers).set(profile).where(eq(organizers.id, organizerId));
      return locked.slug;
    });
    // Public pages: the organizer page, its events (by organizer tag) and the index.
    updateTag(organizerTag(organizerId));
    updateTag(organizerSlugTag(slug));
    updateTag(organizersListTag());
    return ok({ organizerId });
  },
});

/**
 * A verified organizer asks for a new name. The current name stays on every page until
 * an administrator accepts the new one (`decideOrganizerNameAction`); one request waits
 * at a time.
 */
export const requestOrganizerNameChangeAction = createSafeAction({
  name: "organizers.requestNameChange",
  schema: organizerNameRequestSchema,
  guard: ({ organizerId }) => requireOrganizerAccess(organizerId),
  async handler({ organizerId, name, reason }, { userId }) {
    if (!userId) return fail("UNAUTHENTICATED");
    if (!(await consume("organizer-name", organizerId, ORGANIZER.nameRequestsPerHour)))
      return fail("RATE_LIMITED");
    const { db } = await import("@/db");
    return db.transaction(async (tx) => {
      const [current] = await tx
        .select({ name: organizers.name })
        .from(organizers)
        .where(and(eq(organizers.id, organizerId), eq(organizers.status, "approved")))
        .limit(1)
        .for("update");
      if (!current) return fail("ORGANIZER_NOT_APPROVED");
      if (current.name.trim().toLocaleLowerCase() === name.toLocaleLowerCase())
        return fail("ORGANIZER_NAME_UNCHANGED");
      const [waiting] = await tx
        .select({ id: organizerNameRequests.id })
        .from(organizerNameRequests)
        .where(
          and(
            eq(organizerNameRequests.organizerId, organizerId),
            eq(organizerNameRequests.status, "pending"),
          ),
        )
        .limit(1);
      if (waiting) return fail("ORGANIZER_NAME_PENDING");
      const [created] = await tx
        .insert(organizerNameRequests)
        .values({ organizerId, name, reason, requestedBy: userId })
        .returning({ id: organizerNameRequests.id });
      if (!created) throw new Error("Name request not created");
      await writeAudit(tx, {
        actorId: userId,
        actorRole: "user",
        action: "organizer.name_change_requested",
        entityType: "organizer",
        entityId: organizerId,
        metadata: { relatedId: created.id },
      });
      return ok({ requestId: created.id });
    });
  },
});
