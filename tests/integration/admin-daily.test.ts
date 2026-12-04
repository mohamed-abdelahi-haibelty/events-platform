import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, inject, test, vi } from "vitest";

import { createTestDatabase } from "../helpers/db";
import { createOrganizer, createUser } from "../helpers/factories";
import { emailOutbox } from "@/db/schema/email";
import { notifications, pushOutbox, pushSubscriptions } from "@/db/schema/notifications";
import { organizerDocuments, organizers } from "@/db/schema/organizers";
import { RETENTION } from "@/lib/config";

vi.mock("server-only", () => ({}));
vi.stubEnv("APP_ENV", "test");
const database = createTestDatabase(inject("databaseName"));
vi.mock("@/db", () => ({
  get db() {
    return database.db;
  },
}));
const { sendAdminDailySummary } = await import("@/lib/admin/daily-summary");
const { purgeRejectedOrganizerDocuments } = await import("@/lib/retention/organizer-documents");

beforeEach(() => database.reset());
afterAll(() => database.close());

const now = new Date("2026-11-15T03:00:00Z");
const DAY = 86_400_000;

async function subscribe(userId: string) {
  await database.db.insert(pushSubscriptions).values({
    userId,
    endpoint: `https://push.example.test/${userId}`,
    p256dh: "p".repeat(87),
    auth: "a".repeat(22),
    userAgentLabel: "Chrome · Android",
    locale: "ar",
    timeZone: "Africa/Nouakchott",
  });
}

describe("daily admin summary", () => {
  test("is not sent when no queue has work", async () => {
    await subscribe((await createUser(database.db, { role: "admin" })).id);
    await createOrganizer(database.db, { status: "approved" });
    expect(await sendAdminDailySummary(database.db, now)).toEqual({ waiting: 0, queued: 0 });
    expect(await database.db.select().from(emailOutbox)).toEqual([]);
    expect(await database.db.select().from(notifications)).toEqual([]);
    expect(await database.db.select().from(pushOutbox)).toEqual([]);
  });

  test("sends one email per administrator per day with the counts per queue", async () => {
    const admin = await createUser(database.db, { role: "admin", locale: "ar" });
    await subscribe(admin.id);
    await subscribe((await createUser(database.db, { role: "admin", banned: true })).id);
    await createUser(database.db);
    await createOrganizer(database.db, { status: "pending" });
    await createOrganizer(database.db, { status: "pending" });
    expect(await sendAdminDailySummary(database.db, now)).toEqual({ waiting: 2, queued: 1 });
    expect(await database.db.select().from(emailOutbox)).toEqual([
      expect.objectContaining({
        toAddress: admin.email,
        template: "admin-daily-summary",
        locale: "ar",
        payload: { queues: [{ key: "organizers", count: 2 }] },
      }),
    ]);
    // A second run the same day queues nothing more; the next day it does.
    expect(await sendAdminDailySummary(database.db, new Date(now.getTime() + 3_600_000))).toEqual({
      waiting: 2,
      queued: 0,
    });
    expect(await database.db.select().from(pushOutbox)).toEqual([
      expect.objectContaining({ userId: admin.id, category: "admin_queue", sendAfter: now }),
    ]);
    expect(await database.db.select().from(notifications)).toEqual([
      expect.objectContaining({ userId: admin.id, category: "admin_queue", url: "/ar/admin" }),
    ]);
    expect(await sendAdminDailySummary(database.db, new Date(now.getTime() + DAY))).toMatchObject({
      queued: 1,
    });
  });
});

describe("retention of rejected organizers' documents", () => {
  async function organizerWithDocument(
    status: "pending" | "approved" | "rejected",
    reviewedDaysAgo: number,
  ) {
    const organizer = await createOrganizer(database.db, {
      status,
      reviewedAt: new Date(now.getTime() - reviewedDaysAgo * DAY),
    });
    const publicId = `dev/private_document/${organizer.id.replaceAll("-", "")}`;
    await database.db.insert(organizerDocuments).values({
      organizerId: organizer.id,
      assetPublicId: publicId,
      format: "pdf",
      uploadedBy: organizer.ownerUserId,
    });
    return publicId;
  }

  test("deletes only documents of organizers rejected more than 90 days ago, rows and files", async () => {
    const expired = await organizerWithDocument(
      "rejected",
      RETENTION.rejectedOrganizerDocumentsDays + 1,
    );
    const recent = await organizerWithDocument(
      "rejected",
      RETENTION.rejectedOrganizerDocumentsDays - 1,
    );
    const approved = await organizerWithDocument("approved", 400);
    const pending = await organizerWithDocument("pending", 400);
    const remove = vi.fn(async (ids: string[]) => ids.length);
    expect(await purgeRejectedOrganizerDocuments(now, { db: database.db, remove })).toEqual({
      deleted: 1,
    });
    expect(remove).toHaveBeenCalledWith([expired]);
    const kept = (await database.db.select().from(organizerDocuments)).map(
      (row) => row.assetPublicId,
    );
    expect(kept.sort()).toEqual([recent, approved, pending].sort());
    expect(await purgeRejectedOrganizerDocuments(now, { db: database.db, remove })).toEqual({
      deleted: 0,
    });
    expect(remove).toHaveBeenCalledTimes(1);
  });
  test("retention defers an application being resubmitted", async () => {
    const publicId = await organizerWithDocument(
      "rejected",
      RETENTION.rejectedOrganizerDocumentsDays + 1,
    );
    const [document] = await database.db
      .select()
      .from(organizerDocuments)
      .where(eq(organizerDocuments.assetPublicId, publicId));
    if (!document) throw new Error("Missing test document");
    const remove = vi.fn(async (ids: string[]) => ids.length);
    await database.db.transaction(async (tx) => {
      await tx
        .update(organizers)
        .set({ status: "pending" })
        .where(eq(organizers.id, document.organizerId));
      expect(await purgeRejectedOrganizerDocuments(now, { db: database.db, remove })).toEqual({
        deleted: 0,
      });
    });
    expect(await database.db.select().from(organizerDocuments)).toHaveLength(1);
    expect(remove).not.toHaveBeenCalled();
  });
});
