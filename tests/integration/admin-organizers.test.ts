import { eq } from "drizzle-orm";
import type * as OutboxModule from "@/lib/email/outbox";
import type * as SessionModule from "@/lib/authz/session";
import { afterAll, beforeEach, describe, expect, inject, test, vi } from "vitest";
import { createTestDatabase } from "../helpers/db";
import { createOrganizer, createUser } from "../helpers/factories";
import { auditLog } from "@/db/schema/audit";
import { emailOutbox } from "@/db/schema/email";
import { notifications } from "@/db/schema/notifications";
import { organizerDocuments, organizerNameRequests, organizers } from "@/db/schema/organizers";
import { ADMIN } from "@/lib/config";

type Caller = { kind: "anonymous" } | { kind: "user" | "admin"; userId: string };
const state = vi.hoisted(() => {
  process.env.APP_ENV = "test";
  process.env.BETTER_AUTH_SECRET = "integration-admin-secret-of-32-characters!";
  process.env.CLOUDINARY_CLOUD_NAME = "demo";
  process.env.CLOUDINARY_API_KEY = "123";
  process.env.CLOUDINARY_API_SECRET = "secret";
  return { caller: { kind: "anonymous" } as Caller, failEnqueue: false };
});
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ cookie: "hec.session_token=fixture" }),
}));
vi.mock("next/server", () => ({ connection: async () => undefined }));
vi.mock("next/cache", () => ({ updateTag: vi.fn(), cacheTag: vi.fn(), cacheLife: vi.fn() }));
vi.mock("@/lib/auth/server", () => ({ auth: {} }));
vi.mock("@/lib/email/kick", () => ({ kickOutbox: vi.fn() }));
vi.mock("@/lib/email/outbox", async (original) => {
  const actual = await original<typeof OutboxModule>();
  return {
    ...actual,
    enqueue: (async (...args: Parameters<typeof actual.enqueue>) => {
      if (state.failEnqueue) throw new Error("Outbox unavailable");
      return actual.enqueue(...args);
    }) as typeof actual.enqueue,
  };
});
vi.mock("@/lib/authz/session", async (original) => ({
  ...(await original<typeof SessionModule>()),
  readSession: async () =>
    state.caller.kind === "anonymous"
      ? { ok: false, code: "UNAUTHENTICATED" }
      : { ok: true, value: { userId: state.caller.userId, role: state.caller.kind } },
}));
const database = createTestDatabase(inject("databaseName"));
vi.mock("@/db", () => ({
  get db() {
    return database.db;
  },
}));

const { decideOrganizerAction, decideOrganizerNameAction } =
  await import("@/features/organizers/review-actions");
const { listOrganizerQueue, countOrganizersByStatus, getOrganizerReview, listOrganizerTimeline } =
  await import("@/features/organizers/review-queries");
const { GET: openDocument } = await import("@/app/api/private-documents/[id]/route");
const { updateTag } = await import("next/cache");
const { parseReviewQueueParams } = await import("@/features/organizers/lib/review-queue");

const decide = (input: Record<string, unknown>) => decideOrganizerAction(input, "fr");
const view = (id: string) =>
  openDocument(new Request(`http://localhost/api/private-documents/${id}`), {
    params: Promise.resolve({ id }),
  });

let admin: Awaited<ReturnType<typeof createUser>>;
let applicant: Awaited<ReturnType<typeof createUser>>;
let application: Awaited<ReturnType<typeof createOrganizer>>;
let documentId: string;

beforeEach(async () => {
  await database.reset();
  vi.mocked(updateTag).mockClear();
  state.failEnqueue = false;
  admin = await createUser(database.db, { role: "admin", name: "Admin Exemple" });
  applicant = await createUser(database.db, {
    name: "Khalid Exemple",
    phone: "+22222123456",
    locale: "ar",
  });
  application = await createOrganizer(database.db, {
    ownerUserId: applicant.id,
    name: "Comedy Pod",
    slug: "comedy-pod",
    status: "pending",
  });
  const [document] = await database.db
    .insert(organizerDocuments)
    .values({
      organizerId: application.id,
      assetPublicId: "dev/private_document/statutes",
      format: "pdf",
      uploadedBy: applicant.id,
    })
    .returning({ id: organizerDocuments.id });
  if (!document) throw new Error("Document fixture was not inserted");
  documentId = document.id;
  state.caller = { kind: "admin", userId: admin.id };
});
afterAll(() => database.close());

async function statusOf(id = application.id) {
  const [row] = await database.db
    .select({ status: organizers.status, reason: organizers.decisionReason })
    .from(organizers)
    .where(eq(organizers.id, id));
  return row;
}

describe("refusals", () => {
  test("every admin read, decision and the document route refuse anonymous, participant and organizer callers", async () => {
    const participant = await createUser(database.db);
    const organizerOwner = await createUser(database.db);
    await createOrganizer(database.db, { ownerUserId: organizerOwner.id, status: "approved" });
    const callers: [Caller, string, number][] = [
      [{ kind: "anonymous" }, "UNAUTHENTICATED", 401],
      [{ kind: "user", userId: participant.id }, "FORBIDDEN", 403],
      [{ kind: "user", userId: organizerOwner.id }, "FORBIDDEN", 403],
      // The applicant cannot approve their own application or open its documents.
      [{ kind: "user", userId: applicant.id }, "FORBIDDEN", 403],
    ];
    for (const [caller, code, status] of callers) {
      state.caller = caller;
      for (const decision of ["approve", "reject", "suspend", "reinstate"])
        expect(
          await decide({ organizerId: application.id, decision, reason: "Motif suffisant" }),
        ).toMatchObject({ ok: false, error: { code } });
      await expect(listOrganizerQueue(parseReviewQueueParams({}))).rejects.toMatchObject({ code });
      await expect(countOrganizersByStatus()).rejects.toMatchObject({ code });
      await expect(getOrganizerReview(application.id)).rejects.toMatchObject({ code });
      await expect(listOrganizerTimeline(application.id)).rejects.toMatchObject({ code });
      const response = await view(documentId);
      expect(response.status).toBe(status);
      expect(response.headers.get("location")).toBeNull();
      expect(response.headers.get("cache-control")).toContain("no-store");
    }
    expect(await statusOf()).toMatchObject({ status: "pending" });
    expect(await database.db.select().from(auditLog)).toEqual([]);
    expect(await database.db.select().from(emailOutbox)).toEqual([]);
  });
});

describe("decisions", () => {
  test("approve writes the status, the reviewer and the audit row together, then emails the applicant", async () => {
    expect(await decide({ organizerId: application.id, decision: "approve", reason: "" })).toEqual({
      ok: true,
      data: { organizerId: application.id, status: "approved" },
    });
    const [row] = await database.db.select().from(organizers);
    expect(row).toMatchObject({ status: "approved", reviewedBy: admin.id, decisionReason: null });
    expect(row?.reviewedAt).toBeInstanceOf(Date);
    expect(await database.db.select().from(auditLog)).toEqual([
      expect.objectContaining({
        actorId: admin.id,
        actorRole: "admin",
        action: "organizer.approved",
        entityType: "organizer",
        entityId: application.id,
        metadata: {},
      }),
    ]);
    expect(await database.db.select().from(emailOutbox)).toEqual([
      expect.objectContaining({
        toAddress: applicant.email,
        template: "organizer-approved",
        locale: "ar",
        payload: { organizationName: "Comedy Pod" },
      }),
    ]);
    expect(await database.db.select().from(notifications)).toEqual([
      expect.objectContaining({
        userId: applicant.id,
        category: "org_account_events",
        url: "/ar/organizer",
      }),
    ]);
    expect(vi.mocked(updateTag).mock.calls.flat()).toEqual(
      expect.arrayContaining([`organizer:${application.id}`]),
    );
  });

  test("reject without a reason fails validation and writes nothing", async () => {
    for (const reason of [undefined, "", "   "])
      expect(
        await decide({ organizerId: application.id, decision: "reject", reason }),
      ).toMatchObject({
        ok: false,
        error: { code: "VALIDATION_FAILED", fields: { reason: expect.any(String) } },
      });
    expect(await statusOf()).toMatchObject({ status: "pending", reason: null });
    expect(await database.db.select().from(auditLog)).toEqual([]);
  });

  test("reject keeps the reason on the organizer and in the audit log, and sends it to the applicant", async () => {
    const reason = "Justificatif illisible, merci de renvoyer le registre.";
    expect(
      await decide({ organizerId: application.id, decision: "reject", reason: ` ${reason} ` }),
    ).toMatchObject({ ok: true, data: { status: "rejected" } });
    expect(await statusOf()).toEqual({ status: "rejected", reason });
    expect(await database.db.select().from(auditLog)).toEqual([
      expect.objectContaining({
        action: "organizer.rejected",
        actorId: admin.id,
        metadata: { reason },
      }),
    ]);
    expect(await database.db.select().from(emailOutbox)).toEqual([
      expect.objectContaining({
        template: "organizer-rejected",
        payload: { organizationName: "Comedy Pod", reason },
      }),
    ]);
    // Documents stay attached after the decision.
    expect(await database.db.select().from(organizerDocuments)).toHaveLength(1);
  });

  test("a failure inside the decision rolls back the status and the audit row", async () => {
    state.failEnqueue = true;
    expect(await decide({ organizerId: application.id, decision: "approve" })).toMatchObject({
      ok: false,
      error: { code: "UNEXPECTED" },
    });
    expect(await statusOf()).toMatchObject({ status: "pending" });
    expect(await database.db.select().from(auditLog)).toEqual([]);
  });

  test("invalid transitions return INVALID_TRANSITION and change nothing", async () => {
    const reason = "Motif de la décision.";
    expect(
      await decide({ organizerId: application.id, decision: "suspend", reason }),
    ).toMatchObject({
      ok: false,
      error: { code: "INVALID_TRANSITION" },
    });
    expect(await decide({ organizerId: application.id, decision: "approve" })).toMatchObject({
      ok: true,
    });
    for (const input of [
      { decision: "approve" },
      { decision: "reject", reason },
      { decision: "reinstate", reason },
    ])
      expect(await decide({ organizerId: application.id, ...input })).toMatchObject({
        ok: false,
        error: { code: "INVALID_TRANSITION" },
      });
    expect(await statusOf()).toMatchObject({ status: "approved" });
    expect(await database.db.select().from(auditLog)).toHaveLength(1);
    expect(
      await decide({ organizerId: "019a77bc-0800-7000-8000-000000000009", decision: "approve" }),
    ).toMatchObject({ ok: false, error: { code: "NOT_FOUND" } });
  });

  test("suspend and reinstate need a reason, are audited with it and refresh the public pages", async () => {
    await decide({ organizerId: application.id, decision: "approve" });
    expect(
      await decide({
        organizerId: application.id,
        decision: "suspend",
        reason: "Signalements répétés.",
      }),
    ).toMatchObject({ ok: true, data: { status: "suspended" } });
    // Lifting a suspension is a reinstatement, with its reason; "approve" does not apply.
    expect(await decide({ organizerId: application.id, decision: "approve" })).toMatchObject({
      ok: false,
      error: { code: "INVALID_TRANSITION" },
    });
    expect(
      await decide({
        organizerId: application.id,
        decision: "reinstate",
        reason: "Situation régularisée.",
      }),
    ).toMatchObject({ ok: true, data: { status: "approved" } });
    const actions = (await database.db.select().from(auditLog)).map((row) => [
      row.action,
      row.metadata,
    ]);
    expect(actions).toEqual(
      expect.arrayContaining([
        ["organizer.suspended", { reason: "Signalements répétés." }],
        ["organizer.reinstated", { reason: "Situation régularisée." }],
      ]),
    );
    // Only approval and refusal email the applicant.
    expect((await database.db.select().from(emailOutbox)).map((row) => row.template)).toEqual([
      "organizer-approved",
    ]);
  });
});

describe("documents", () => {
  test("an administrator's view writes an audit row and redirects to a five-minute signed link", async () => {
    const before = Math.floor(Date.now() / 1000);
    const response = await view(documentId);
    expect(response.status).toBe(307);
    expect(response.headers.get("cache-control")).toContain("no-store");
    const location = new URL(response.headers.get("location") ?? "");
    expect(location.origin).toBe("https://api.cloudinary.com");
    expect(location.searchParams.get("public_id")).toBe("dev/private_document/statutes");
    expect(location.searchParams.get("type")).toBe("authenticated");
    const expiresAt = Number(location.searchParams.get("expires_at"));
    expect(expiresAt - before).toBeGreaterThanOrEqual(ADMIN.documentLinkSeconds);
    expect(expiresAt - before).toBeLessThanOrEqual(ADMIN.documentLinkSeconds + 2);
    expect(await database.db.select().from(auditLog)).toEqual([
      expect.objectContaining({
        actorId: admin.id,
        actorRole: "admin",
        action: "organizer_document.viewed",
        entityType: "organizer_document",
        entityId: documentId,
        metadata: { relatedId: application.id },
      }),
    ]);
  });

  test("an unknown or malformed document id is not found and not logged", async () => {
    for (const id of ["019a77bc-0800-7000-8000-000000000009", "not-a-uuid"])
      expect((await view(id)).status).toBe(404);
    expect(await database.db.select().from(auditLog)).toEqual([]);
  });
});

describe("queue and review", () => {
  test("lists by status, oldest first, searches by name and pages with a cursor", async () => {
    const older = await createOrganizer(database.db, {
      name: "Association Jeunes Talents",
      status: "pending",
      createdAt: new Date(Date.now() - 86_400_000),
    });
    await createOrganizer(database.db, { name: "Tech Nouadhibou", status: "approved" });
    const pending = await listOrganizerQueue(parseReviewQueueParams({}));
    expect(pending.rows.map((row) => row.id)).toEqual([older.id, application.id]);
    // Each row says how many supporting documents the application carries.
    expect(pending.rows.map((row) => row.documentCount)).toEqual([0, 1]);
    expect(pending.next).toBeNull();
    const newest = await listOrganizerQueue(parseReviewQueueParams({ sort: "newest" }));
    expect(newest.rows.map((row) => row.id)).toEqual([application.id, older.id]);
    const searched = await listOrganizerQueue(parseReviewQueueParams({ q: "comedy" }));
    expect(searched.rows.map((row) => row.name)).toEqual(["Comedy Pod"]);
    const approved = await listOrganizerQueue(parseReviewQueueParams({ status: "approved" }));
    expect(approved.rows.map((row) => row.name)).toEqual(["Tech Nouadhibou"]);
    expect(await countOrganizersByStatus()).toEqual({
      pending: 2,
      approved: 1,
      rejected: 0,
      suspended: 0,
    });

    for (let index = 0; index < ADMIN.pageSize; index += 1)
      await createOrganizer(database.db, { name: `Pending ${index}`, status: "pending" });
    const first = await listOrganizerQueue(parseReviewQueueParams({}));
    expect(first.rows).toHaveLength(ADMIN.pageSize);
    expect(first.next).not.toBeNull();
    const second = await listOrganizerQueue({ ...parseReviewQueueParams({}), cursor: first.next });
    expect(second.rows).toHaveLength(2);
    expect(new Set([...first.rows, ...second.rows].map((row) => row.id)).size).toBe(
      ADMIN.pageSize + 2,
    );
  });

  test("the review shows the application, the applicant's contact details, documents and the timeline", async () => {
    await decide({ organizerId: application.id, decision: "reject", reason: "Registre manquant." });
    const review = await getOrganizerReview(application.id);
    expect(review).toMatchObject({
      id: application.id,
      name: "Comedy Pod",
      status: "rejected",
      applicant: { name: "Khalid Exemple", email: applicant.email, phone: "+22222123456" },
      documents: [{ id: documentId, format: "pdf", createdAt: expect.any(Date) }],
    });
    expect(await getOrganizerReview("019a77bc-0800-7000-8000-000000000009")).toBeNull();
    expect(await getOrganizerReview("nope")).toBeNull();
    expect(await listOrganizerTimeline(application.id)).toEqual([
      expect.objectContaining({
        action: "organizer.rejected",
        actorRole: "admin",
        actorName: "Admin Exemple",
        reason: "Registre manquant.",
      }),
    ]);
  });
});

describe("name changes", () => {
  async function nameRequest() {
    await database.db
      .update(organizers)
      .set({ status: "approved" })
      .where(eq(organizers.id, application.id));
    const [request] = await database.db
      .insert(organizerNameRequests)
      .values({
        organizerId: application.id,
        name: "Comedy Pod Nouakchott",
        reason: "Nouveau nom officiel.",
        requestedBy: applicant.id,
      })
      .returning({ id: organizerNameRequests.id });
    if (!request) throw new Error("Name request fixture was not inserted");
    return request.id;
  }
  const decideName = (input: Record<string, unknown>) => decideOrganizerNameAction(input, "fr");

  test("accepting renames the organizer (same address), audits it and refreshes its pages", async () => {
    const requestId = await nameRequest();
    expect(await getOrganizerReview(application.id)).toMatchObject({
      nameRequest: { id: requestId, name: "Comedy Pod Nouakchott" },
    });
    expect(await decideName({ requestId, decision: "approve" })).toMatchObject({ ok: true });
    const [renamed] = await database.db
      .select()
      .from(organizers)
      .where(eq(organizers.id, application.id));
    expect(renamed).toMatchObject({ name: "Comedy Pod Nouakchott", slug: "comedy-pod" });
    const [request] = await database.db.select().from(organizerNameRequests);
    expect(request).toMatchObject({ status: "approved", decidedBy: admin.id });
    expect(await database.db.select().from(auditLog)).toEqual([
      expect.objectContaining({
        action: "organizer.renamed",
        actorRole: "admin",
        entityId: application.id,
        metadata: { relatedId: requestId },
      }),
    ]);
    expect(vi.mocked(updateTag).mock.calls.flat()).toEqual(
      expect.arrayContaining([`organizer:${application.id}`, "organizer-slug:comedy-pod"]),
    );
    expect(await getOrganizerReview(application.id)).toMatchObject({ nameRequest: null });
    // A decided request cannot be decided again.
    expect(await decideName({ requestId, decision: "refuse", reason: "Trop tard." })).toMatchObject(
      { ok: false, error: { code: "INVALID_TRANSITION" } },
    );
  });

  test("refusing needs a reason, keeps the name and records the reason", async () => {
    const requestId = await nameRequest();
    expect(await decideName({ requestId, decision: "refuse", reason: " " })).toMatchObject({
      ok: false,
      error: { code: "VALIDATION_FAILED" },
    });
    const reason = "Le nouveau nom ne figure pas dans les statuts.";
    expect(await decideName({ requestId, decision: "refuse", reason })).toMatchObject({
      ok: true,
    });
    const [kept] = await database.db
      .select()
      .from(organizers)
      .where(eq(organizers.id, application.id));
    expect(kept?.name).toBe("Comedy Pod");
    const [request] = await database.db.select().from(organizerNameRequests);
    expect(request).toMatchObject({ status: "refused", decisionReason: reason });
    expect(await database.db.select().from(auditLog)).toEqual([
      expect.objectContaining({
        action: "organizer.name_change_refused",
        metadata: { relatedId: requestId, reason },
      }),
    ]);
  });

  test("only administrators decide on a name", async () => {
    const requestId = await nameRequest();
    state.caller = { kind: "user", userId: applicant.id };
    expect(await decideName({ requestId, decision: "approve" })).toMatchObject({
      ok: false,
      error: { code: "FORBIDDEN" },
    });
    const [request] = await database.db.select().from(organizerNameRequests);
    expect(request?.status).toBe("pending");
  });
});
