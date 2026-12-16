import { and, eq } from "drizzle-orm";
import type * as SessionModule from "@/lib/authz/session";
import { beforeEach, describe, expect, inject, test, vi } from "vitest";

import { auditLog } from "@/db/schema/audit";
import { emailOutbox } from "@/db/schema/email";
import { notifications } from "@/db/schema/notifications";
import { registrations } from "@/db/schema/registrations";
import { supportRequests } from "@/db/schema/support-requests";
import { countAdminQueues } from "@/lib/admin/queues";
import { PRIVACY_POLICY_VERSION } from "@/lib/config";

import type { KeysetCursor } from "@/lib/keyset-cursor";

import { createTestDatabase } from "../helpers/db";
import { createEvent, createOrganizer, createUser } from "../helpers/factories";

const state = vi.hoisted(() => {
  process.env.APP_ENV = "test";
  process.env.BETTER_AUTH_SECRET = "integration-support-secret-32-chars!!";
  return { userId: "", role: "user" as "user" | "admin" };
});
vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({
  connection: async () => undefined,
  after: (task: () => unknown) => task(),
}));
vi.mock("next/cache", () => ({ updateTag: vi.fn() }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ cookie: "hec.session_token=fixture" }),
}));
vi.mock("@/lib/auth/server", () => ({ auth: {} }));
vi.mock("@/lib/email/kick", () => ({ kickOutbox: vi.fn() }));
vi.mock("@/lib/analytics/server", () => ({ trackServer: vi.fn() }));
vi.mock("@/lib/authz/session", async (original) => ({
  ...(await original<typeof SessionModule>()),
  readSession: async () =>
    state.userId
      ? { ok: true, value: { userId: state.userId, role: state.role } }
      : { ok: false, code: "UNAUTHENTICATED" },
}));
const database = createTestDatabase(inject("databaseName"));
vi.mock("@/db", () => ({
  get db() {
    return database.db;
  },
}));

const {
  createSupportRequestAction,
  withdrawSupportRequestAction,
  changeSupportStatusAction,
  assignSupportRequestAction,
  saveSupportNotesAction,
} = await import("@/features/support/actions");
const {
  countSupportRequests,
  getSupportRequestForAdmin,
  listOwnSupportRequests,
  listSupportBoard,
  listSupportRequests,
} = await import("@/features/support/queries");

const db = database.db;
let ownerId: string;
let organizerId: string;
let otherOwnerId: string;
let otherOrganizerId: string;
let adminId: string;
let eventId: string;
const as = (userId: string, role: "user" | "admin" = "user") =>
  Object.assign(state, { userId, role });

const request = (overrides: Record<string, unknown> = {}) => ({
  organizerId,
  kind: "communication",
  eventId: "",
  message: "Nous cherchons de l’aide pour annoncer notre salon.",
  contactMethod: "email",
  contactValue: "contact@club.example",
  preferredTime: "Le matin",
  ...overrides,
});

async function sendRequest(overrides: Record<string, unknown> = {}) {
  as(ownerId);
  const result = await createSupportRequestAction(request(overrides), "fr");
  if (!result.ok) throw new Error(`request refused: ${result.error.code}`);
  return result.data.id;
}

beforeEach(async () => {
  await database.reset();
  Object.assign(state, { userId: "", role: "user" });
  ownerId = (await createUser(db, { email: "owner@club.example" })).id;
  organizerId = (await createOrganizer(db, { ownerUserId: ownerId })).id;
  otherOwnerId = (await createUser(db)).id;
  otherOrganizerId = (await createOrganizer(db, { ownerUserId: otherOwnerId })).id;
  adminId = (await createUser(db, { role: "admin", name: "Admin Agence" })).id;
  eventId = (
    await createEvent(
      db,
      { organizerId, status: "published" },
      {
        translations: [{ locale: "fr", title: "Salon des clubs" }],
      },
    )
  ).id;
});

describe("organizer requests", () => {
  test("an approved organizer sends a request: stored, confirmed by email, logged", async () => {
    const id = await sendRequest({ eventId, kind: "sponsorship" });
    const [row] = await db.select().from(supportRequests).where(eq(supportRequests.id, id));
    expect(row).toMatchObject({ organizerId, eventId, kind: "sponsorship", status: "new" });
    const mails = await db
      .select({ template: emailOutbox.template, to: emailOutbox.toAddress })
      .from(emailOutbox);
    expect(mails).toEqual([{ template: "support-request-received", to: "owner@club.example" }]);
    const audits = await db
      .select({ action: auditLog.action })
      .from(auditLog)
      .where(eq(auditLog.entityId, id));
    expect(audits).toEqual([{ action: "support_request.created" }]);
  });

  test("a phone contact is stored as E.164 and an invalid one is refused", async () => {
    const id = await sendRequest({ contactMethod: "phone", contactValue: "36 00 11 22" });
    const [row] = await db
      .select({ contact: supportRequests.contactValue })
      .from(supportRequests)
      .where(eq(supportRequests.id, id));
    expect(row?.contact).toBe("+22236001122");
    const refused = await createSupportRequestAction(
      request({ contactMethod: "phone", contactValue: "12" }),
      "fr",
    );
    expect(refused.ok).toBe(false);
  });

  test("two taps are enough: no message, any need, and administrators are told at once", async () => {
    const id = await sendRequest({
      kind: "other",
      message: "",
      preferredTime: undefined,
      contactMethod: "phone",
      contactValue: "36 00 11 22",
    });
    const [row] = await db.select().from(supportRequests).where(eq(supportRequests.id, id));
    expect(row).toMatchObject({ kind: "other", message: null, contactValue: "+22236001122" });
    const told = await db
      .select({ userId: notifications.userId, url: notifications.url })
      .from(notifications);
    expect(told).toEqual([{ userId: adminId, url: `/fr/admin/support/${id}` }]);
  });

  test("the organizer withdraws a request until the agency has called", async () => {
    const id = await sendRequest();
    as(otherOwnerId);
    expect(await withdrawSupportRequestAction({ requestId: id }, "fr")).toMatchObject({
      ok: false,
      error: { code: "NOT_FOUND" },
    });
    as(ownerId);
    expect(await withdrawSupportRequestAction({ requestId: id }, "fr")).toMatchObject({ ok: true });
    const [row] = await db.select().from(supportRequests).where(eq(supportRequests.id, id));
    expect(row?.status).toBe("closed");

    const called = await sendRequest();
    as(adminId, "admin");
    await changeSupportStatusAction({ requestId: called, status: "contacted" }, "fr");
    as(ownerId);
    expect(await withdrawSupportRequestAction({ requestId: called }, "fr")).toMatchObject({
      ok: false,
      error: { code: "SUPPORT_STATUS_INVALID" },
    });
  });

  test("another organizer's id or event is refused", async () => {
    as(ownerId);
    const foreign = await createSupportRequestAction(
      request({ organizerId: otherOrganizerId }),
      "fr",
    );
    expect(foreign).toMatchObject({ ok: false, error: { code: "FORBIDDEN" } });
    const otherEvent = (await createEvent(db, { organizerId: otherOrganizerId })).id;
    const foreignEvent = await createSupportRequestAction(request({ eventId: otherEvent }), "fr");
    expect(foreignEvent).toMatchObject({ ok: false, error: { code: "FORBIDDEN" } });
    expect(await db.select().from(supportRequests)).toHaveLength(0);
  });

  test("an organizer sees only their own requests and never the internal notes or owner", async () => {
    const mine = await sendRequest();
    as(otherOwnerId);
    const theirs = await createSupportRequestAction(
      request({ organizerId: otherOrganizerId }),
      "fr",
    );
    expect(theirs.ok).toBe(true);
    as(adminId, "admin");
    await assignSupportRequestAction({ requestId: mine, assigneeId: adminId }, "fr");
    await saveSupportNotesAction(
      { requestId: mine, internalNotes: "Budget serré, rappeler", publicNote: "Appel jeudi." },
      "fr",
    );

    as(ownerId);
    const page = await listOwnSupportRequests(null, "fr");
    expect(page?.rows.map((row) => row.id)).toEqual([mine]);
    const [row] = page?.rows ?? [];
    expect(row?.publicNote).toBe("Appel jeudi.");
    expect(Object.keys(row ?? {})).not.toContain("internalNotes");
    expect(Object.keys(row ?? {})).not.toContain("assigneeId");
    expect(JSON.stringify(page)).not.toContain("Budget serré");
  });
});

describe("administrator handling", () => {
  test("only administrators assign, change status or write notes", async () => {
    const id = await sendRequest();
    as(ownerId);
    for (const result of [
      await changeSupportStatusAction({ requestId: id, status: "contacted" }, "fr"),
      await assignSupportRequestAction({ requestId: id, assigneeId: ownerId }, "fr"),
      await saveSupportNotesAction({ requestId: id, internalNotes: "x" }, "fr"),
    ])
      expect(result).toMatchObject({ ok: false, error: { code: "FORBIDDEN" } });
    await expect(getSupportRequestForAdmin(id, "fr")).rejects.toThrow();
    const [row] = await db.select().from(supportRequests).where(eq(supportRequests.id, id));
    expect(row).toMatchObject({ status: "new", assigneeId: null, internalNotes: null });
  });

  test("status, owner and notes changes write audit rows; the public note is emailed", async () => {
    const id = await sendRequest();
    as(adminId, "admin");
    expect(
      await assignSupportRequestAction({ requestId: id, assigneeId: adminId }, "fr"),
    ).toMatchObject({ ok: true });
    expect(
      await changeSupportStatusAction({ requestId: id, status: "contacted" }, "fr"),
    ).toMatchObject({ ok: true });
    expect(
      await saveSupportNotesAction(
        {
          requestId: id,
          internalNotes: "Rappeler après le devis",
          publicNote: "Nous vous appelons jeudi.",
          followUpOn: "2026-11-25",
        },
        "fr",
      ),
    ).toMatchObject({ ok: true, data: { emailed: true } });
    const audits = await db
      .select({ action: auditLog.action, actorId: auditLog.actorId, metadata: auditLog.metadata })
      .from(auditLog)
      .where(and(eq(auditLog.entityType, "support_request"), eq(auditLog.entityId, id)));
    expect(audits.map((entry) => entry.action).sort()).toEqual([
      "support_request.assigned",
      "support_request.created",
      "support_request.follow_up_set",
      "support_request.internal_notes_updated",
      "support_request.public_note_updated",
      "support_request.status_changed",
    ]);
    expect(audits.find((entry) => entry.action === "support_request.status_changed")).toMatchObject(
      { actorId: adminId, metadata: { from: "new", to: "contacted" } },
    );
    expect(audits.find((entry) => entry.action === "support_request.assigned")).toMatchObject({
      metadata: { to: adminId },
    });
    // Notes never enter the audit log.
    expect(JSON.stringify(audits)).not.toContain("Rappeler");
    const mails = await db
      .select({ template: emailOutbox.template, payload: emailOutbox.payload })
      .from(emailOutbox)
      .where(eq(emailOutbox.template, "support-request-updated"));
    expect(mails).toEqual([
      {
        template: "support-request-updated",
        payload: { kind: "communication", note: "Nous vous appelons jeudi." },
      },
    ]);
    // Saving the same values again changes and sends nothing.
    await saveSupportNotesAction(
      {
        requestId: id,
        internalNotes: "Rappeler après le devis",
        publicNote: "Nous vous appelons jeudi.",
        followUpOn: "2026-11-25",
      },
      "fr",
    );
    expect(
      await db
        .select()
        .from(emailOutbox)
        .where(eq(emailOutbox.template, "support-request-updated")),
    ).toHaveLength(1);
  });

  test("a status cannot move backwards and the owner must be an administrator", async () => {
    const id = await sendRequest();
    as(adminId, "admin");
    await changeSupportStatusAction({ requestId: id, status: "won" }, "fr");
    expect(
      await changeSupportStatusAction({ requestId: id, status: "contacted" }, "fr"),
    ).toMatchObject({
      ok: false,
      error: { code: "SUPPORT_STATUS_INVALID" },
    });
    expect(
      await assignSupportRequestAction({ requestId: id, assigneeId: ownerId }, "fr"),
    ).toMatchObject({
      ok: false,
      error: { code: "VALIDATION_FAILED" },
    });
  });

  const read = (change: Partial<Parameters<typeof listSupportRequests>[0]> = {}) =>
    listSupportRequests(
      { kind: null, status: "all", owner: null, search: null, sort: "newest", ...change },
      { cursor: null, back: false },
      "fr",
    );
  const ids = async (change: Parameters<typeof read>[0] = {}) =>
    (await read(change)).rows.map((row) => row.id);

  test("the list filters by kind, status and owner", async () => {
    const first = await sendRequest({ kind: "communication" });
    const second = await sendRequest({ kind: "sponsorship" });
    as(adminId, "admin");
    await changeSupportStatusAction({ requestId: second, status: "contacted" }, "fr");
    await assignSupportRequestAction({ requestId: first, assigneeId: adminId }, "fr");
    expect(await ids()).toEqual([second, first]);
    expect(await ids({ kind: "sponsorship" })).toEqual([second]);
    expect(await ids({ status: "new" })).toEqual([first]);
    expect(await ids({ owner: adminId })).toEqual([first]);
    expect(await ids({ status: "contacted", owner: "none" })).toEqual([second]);
  });

  test("what is left to do: new requests oldest first, then due follow-ups, then the rest", async () => {
    const row = async (values: Partial<typeof supportRequests.$inferInsert>, createdAt: string) => {
      const [created] = await db
        .insert(supportRequests)
        .values({
          organizerId,
          kind: "other",
          contactMethod: "phone",
          contactValue: "+22246445566",
          locale: "fr",
          createdAt: new Date(createdAt),
          ...values,
        })
        .returning({ id: supportRequests.id });
      return created?.id ?? "";
    };
    const open = await row({ status: "contacted", followUpOn: "2099-01-01" }, "2026-11-01T10:00Z");
    const newer = await row({ eventId }, "2026-11-12T10:00Z");
    const lateFollowUp = await row(
      { status: "proposal_sent", followUpOn: "2026-11-10" },
      "2026-11-02T10:00Z",
    );
    const earlier = await row(
      { status: "contacted", followUpOn: "2026-11-05" },
      "2026-11-03T10:00Z",
    );
    const oldest = await row({}, "2026-11-10T10:00Z");
    const won = await row({ status: "won" }, "2026-11-04T10:00Z");
    as(adminId, "admin");
    expect(await ids({ status: "todo", sort: "priority" })).toEqual([
      oldest,
      newer,
      earlier,
      lateFollowUp,
      open,
    ]);
    expect(await ids({ status: "due", sort: "priority" })).toEqual([earlier, lateFollowUp]);
    expect(await ids({ status: "finished" })).toEqual([won]);
    // Someone calls back: their number, or the event they talk about.
    expect(await ids({ search: "46 44 55" })).toHaveLength(6);
    expect(await ids({ search: "salon des" })).toEqual([newer]);
    expect(await countSupportRequests({ kind: null, owner: null, search: null })).toEqual({
      todo: 5,
      new: 2,
      due: 2,
      finished: 1,
      all: 6,
      late: 2,
    });
    const board = await listSupportBoard({ kind: null, owner: null }, "fr");
    expect(board.find(({ status }) => status === "new")).toMatchObject({ total: 2 });
    expect(board[0]?.rows.map(({ id }) => id)).toEqual([oldest, newer]);
  });

  test("pages by urgency go forward and back without a gap", async () => {
    const values = Array.from({ length: 23 }, (_, index) => ({
      organizerId,
      kind: "other" as const,
      contactMethod: "phone" as const,
      contactValue: "+22246445566",
      locale: "fr",
      status: index % 2 === 0 ? ("new" as const) : ("contacted" as const),
      createdAt: new Date(Date.UTC(2026, 9, index + 1)),
    }));
    await db.insert(supportRequests).values(values);
    as(adminId, "admin");
    const page = (cursor: KeysetCursor | null, back = false) =>
      listSupportRequests(
        { kind: null, status: "todo", owner: null, search: null, sort: "priority" },
        { cursor, back },
        "fr",
      );
    const first = await page(null);
    const second = await page(first.next);
    expect(first.rows).toHaveLength(20);
    expect(second.rows).toHaveLength(3);
    expect(new Set([...first.rows, ...second.rows].map((row) => row.id)).size).toBe(23);
    expect((await page(second.previous, true)).rows.map((row) => row.id)).toEqual(
      first.rows.map((row) => row.id),
    );
  });
});

describe("data boundary", () => {
  test("the admin request detail carries no registration and no participant field", async () => {
    const participant = await createUser(db, {
      email: "aicha@participant.example",
      name: "Aïcha Mint Ahmed",
    });
    const [registration] = await db
      .insert(registrations)
      .values({
        eventId,
        userId: participant.id,
        sharedProfile: { first_name: "Aïcha", last_name: "Mint Ahmed", phone: "+22236009988" },
        consentPolicyVersion: PRIVACY_POLICY_VERSION,
        consentedAt: new Date("2026-11-10T10:00Z"),
        cardToken: "support-card-token-0001",
        qrNonce: "support-nonce-1",
      })
      .returning({ id: registrations.id });
    const { events } = await import("@/db/schema/events");
    await db.update(events).set({ registeredCount: 1 }).where(eq(events.id, eventId));
    const id = await sendRequest({ eventId });

    as(adminId, "admin");
    const detail = await getSupportRequestForAdmin(id, "fr");
    expect(Object.keys(detail ?? {}).sort()).toEqual(["event", "history", "request"]);
    expect(Object.keys(detail?.event ?? {}).sort()).toEqual([
      "id",
      "registeredCount",
      "slug",
      "startsAt",
      "status",
      "timeZone",
      "title",
    ]);
    expect(detail?.event).toMatchObject({ title: "Salon des clubs", registeredCount: 1 });
    expect(Object.keys(detail?.request ?? {}).sort()).toEqual([
      "assigneeId",
      "contactMethod",
      "contactValue",
      "createdAt",
      "followUpOn",
      "id",
      "internalNotes",
      "kind",
      "message",
      "organizer",
      "preferredTime",
      "publicNote",
      "publicNoteAt",
      "status",
    ]);
    const payload = JSON.stringify(detail);
    for (const personal of [
      registration?.id ?? "missing",
      participant.id,
      "aicha@participant.example",
      "Aïcha",
      "Mint Ahmed",
      "+22236009988",
      "support-card-token-0001",
    ])
      expect(payload).not.toContain(personal);
  });
});

describe("daily summary", () => {
  test("new requests and open requests whose follow-up has come are counted", async () => {
    const fresh = await sendRequest();
    const due = await sendRequest();
    const later = await sendRequest();
    const done = await sendRequest();
    as(adminId, "admin");
    await changeSupportStatusAction({ requestId: due, status: "contacted" }, "fr");
    await saveSupportNotesAction({ requestId: due, followUpOn: "2026-01-01" }, "fr");
    await changeSupportStatusAction({ requestId: later, status: "contacted" }, "fr");
    await saveSupportNotesAction({ requestId: later, followUpOn: "2999-01-01" }, "fr");
    await changeSupportStatusAction({ requestId: done, status: "lost" }, "fr");
    await saveSupportNotesAction({ requestId: done, followUpOn: "2026-01-01" }, "fr");
    const queues = await countAdminQueues(db);
    expect(queues.find((queue) => queue.key === "support")?.count).toBe(1);
    expect(queues.find((queue) => queue.key === "followUps")?.count).toBe(1);
    expect(fresh).toBeTruthy();
  });
});
