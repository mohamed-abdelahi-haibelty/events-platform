import "server-only";

import { and, asc, count, desc, eq, ilike, sql, type SQL } from "drizzle-orm";
import { z } from "zod";

import { auditLog } from "@/db/schema/audit";
import { user } from "@/db/schema/auth";
import { organizerDocuments, organizerNameRequests, organizers } from "@/db/schema/organizers";
import { requireAdmin } from "@/lib/authz";
import { ADMIN, ORGANIZER } from "@/lib/config";
import { AppError } from "@/lib/errors/app-error";
import type { KeysetCursor } from "@/lib/keyset-cursor";

import {
  REVIEW_STATUSES,
  parseReviewQueueParams,
  type ReviewQueueParams,
} from "./lib/review-queue";
import type { OrganizerStatus } from "./lib/status";

// Administrator reads for organizer verification. Each one authorizes on its own call
// (a layout is not a boundary) and none is cached: they carry personal data.

async function adminDb() {
  const actor = await requireAdmin();
  if (!actor.ok) throw new AppError(actor.code);
  const { db } = await import("@/db");
  return db;
}

/** Postgres keeps microseconds; the cursor must too (see `KeysetCursor`). */
const createdAtText = sql<string>`to_char(${organizers.createdAt} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;

/** `%`, `_` and `\` in a search are literal characters, not patterns. */
function containsPattern(text: string) {
  return `%${text.replace(/[\\%_]/g, (character) => `\\${character}`)}%`;
}

/** One page of the organizer queue: one status, optional name search, by application date. */
export async function listOrganizerQueue(params: ReviewQueueParams) {
  const db = await adminDb();
  const newest = params.sort === "newest";
  const conditions: SQL[] = [eq(organizers.status, params.status)];
  if (params.q) conditions.push(ilike(organizers.name, containsPattern(params.q)));
  if (params.cursor) {
    const position = sql`(${params.cursor.at}::timestamptz, ${params.cursor.id}::uuid)`;
    conditions.push(
      newest
        ? sql`(${organizers.createdAt}, ${organizers.id}) < ${position}`
        : sql`(${organizers.createdAt}, ${organizers.id}) > ${position}`,
    );
  }
  const order = newest ? desc : asc;
  const rows = await db
    .select({
      id: organizers.id,
      name: organizers.name,
      organizationType: organizers.organizationType,
      cityId: organizers.cityId,
      status: organizers.status,
      createdAt: organizers.createdAt,
      // Supporting documents attached: tells the queue which applications can be decided.
      documentCount:
        // Qualified by hand: inside a subquery Drizzle leaves the outer column unqualified.
        sql<number>`(select count(*) from ${organizerDocuments} where ${organizerDocuments.organizerId} = ${organizers}.id)`.mapWith(
          Number,
        ),
      cursorAt: createdAtText,
    })
    .from(organizers)
    .where(and(...conditions))
    .orderBy(order(organizers.createdAt), order(organizers.id))
    .limit(ADMIN.pageSize + 1);
  const page = rows.slice(0, ADMIN.pageSize);
  const last = page.at(-1);
  const next: KeysetCursor | null =
    rows.length > ADMIN.pageSize && last ? { at: last.cursorAt, id: last.id } : null;
  const items = page.map((row) => ({
    id: row.id,
    name: row.name,
    organizationType: row.organizationType,
    cityId: row.cityId,
    status: row.status,
    createdAt: row.createdAt,
    documentCount: row.documentCount,
  }));
  return { rows: items, next };
}

/** Organizers per status, for the queue's tabs (one grouped query). */
export async function countOrganizersByStatus(): Promise<Record<OrganizerStatus, number>> {
  const db = await adminDb();
  const rows = await db
    .select({ status: organizers.status, value: count() })
    .from(organizers)
    .groupBy(organizers.status);
  const counts = Object.fromEntries(REVIEW_STATUSES.map((status) => [status, 0])) as Record<
    OrganizerStatus,
    number
  >;
  for (const row of rows) counts[row.status] = row.value;
  return counts;
}

/**
 * Everything needed to decide on one organizer: the application, the applicant's
 * account (name, verified email, phone: needed to verify) and the document IDs.
 * Documents are opened only through `/api/private-documents/[id]`.
 */
export async function getOrganizerReview(organizerId: string) {
  const db = await adminDb();
  if (!z.uuid().safeParse(organizerId).success) return null;
  const [row] = await db
    .select({
      id: organizers.id,
      name: organizers.name,
      slug: organizers.slug,
      status: organizers.status,
      organizationType: organizers.organizationType,
      cityId: organizers.cityId,
      description: organizers.description,
      websiteUrl: organizers.websiteUrl,
      contactEmail: organizers.contactEmail,
      contactPhone: organizers.contactPhone,
      decisionReason: organizers.decisionReason,
      reviewedAt: organizers.reviewedAt,
      createdAt: organizers.createdAt,
      applicantName: user.name,
      applicantFirstName: user.firstName,
      applicantLastName: user.lastName,
      applicantEmail: user.email,
      applicantPhone: user.phone,
    })
    .from(organizers)
    .innerJoin(user, eq(user.id, organizers.ownerUserId))
    .where(eq(organizers.id, organizerId))
    .limit(1);
  if (!row) return null;
  const [documents, [nameRequest]] = await Promise.all([
    db
      .select({
        id: organizerDocuments.id,
        format: organizerDocuments.format,
        createdAt: organizerDocuments.createdAt,
      })
      .from(organizerDocuments)
      .where(eq(organizerDocuments.organizerId, organizerId))
      .orderBy(asc(organizerDocuments.createdAt), asc(organizerDocuments.id))
      .limit(ORGANIZER.maxDocuments),
    db
      .select({
        id: organizerNameRequests.id,
        name: organizerNameRequests.name,
        reason: organizerNameRequests.reason,
        createdAt: organizerNameRequests.createdAt,
      })
      .from(organizerNameRequests)
      .where(
        and(
          eq(organizerNameRequests.organizerId, organizerId),
          eq(organizerNameRequests.status, "pending"),
        ),
      )
      .limit(1),
  ]);
  const {
    applicantName,
    applicantFirstName,
    applicantLastName,
    applicantEmail,
    applicantPhone,
    ...organizer
  } = row;
  const profileName = [applicantFirstName, applicantLastName].filter(Boolean).join(" ").trim();
  return {
    ...organizer,
    applicant: { name: profileName || applicantName, email: applicantEmail, phone: applicantPhone },
    documents,
    nameRequest: nameRequest ?? null,
  };
}

const metadataSchema = z.object({ reason: z.string().optional() });

/** The organizer's audit entries, newest first, with the actor's display name. */
export async function listOrganizerTimeline(organizerId: string) {
  const db = await adminDb();
  if (!z.uuid().safeParse(organizerId).success) return [];
  const rows = await db
    .select({
      id: auditLog.id,
      action: auditLog.action,
      actorRole: auditLog.actorRole,
      actorName: user.name,
      actorFirstName: user.firstName,
      actorLastName: user.lastName,
      metadata: auditLog.metadata,
      createdAt: auditLog.createdAt,
    })
    .from(auditLog)
    .leftJoin(user, eq(user.id, auditLog.actorId))
    .where(and(eq(auditLog.entityType, "organizer"), eq(auditLog.entityId, organizerId)))
    .orderBy(desc(auditLog.createdAt), desc(auditLog.id))
    .limit(ADMIN.timelineLimit);
  return rows.map(({ actorFirstName, actorLastName, actorName, metadata, ...row }) => {
    const profileName = [actorFirstName, actorLastName].filter(Boolean).join(" ").trim();
    const parsed = metadataSchema.safeParse(metadata);
    return {
      ...row,
      actorName: profileName || actorName,
      reason: parsed.success ? (parsed.data.reason ?? null) : null,
    };
  });
}

/** Verified organizers waiting for a decision on a new name, oldest first. */
export async function listPendingNameRequests() {
  const db = await adminDb();
  return db
    .select({
      organizerId: organizerNameRequests.organizerId,
      currentName: organizers.name,
      name: organizerNameRequests.name,
      createdAt: organizerNameRequests.createdAt,
    })
    .from(organizerNameRequests)
    .innerJoin(organizers, eq(organizers.id, organizerNameRequests.organizerId))
    .where(eq(organizerNameRequests.status, "pending"))
    .orderBy(asc(organizerNameRequests.createdAt), asc(organizerNameRequests.id))
    .limit(ADMIN.pageSize);
}

/** The oldest pending application other than `currentId`, to continue the queue. */
export async function getNextOrganizerToReview(currentId: string) {
  const page = await listOrganizerQueue(parseReviewQueueParams({}));
  return page.rows.find((row) => row.id !== currentId)?.id ?? null;
}
