import { and, eq } from "drizzle-orm";
import type * as SessionModule from "@/lib/authz/session";
import type * as OutboxModule from "@/lib/email/outbox";
import { createUploadName } from "@/lib/cloudinary/upload-owner";
import type { CloudinaryAsset } from "@/lib/cloudinary/admin";
import { afterAll, beforeEach, describe, expect, inject, test, vi } from "vitest";
import { createTestDatabase } from "../helpers/db";
import { createEvent, createOrganizer, createUser } from "../helpers/factories";
import { auditLog } from "@/db/schema/audit";
import { eventClaims } from "@/db/schema/claims";
import { emailOutbox } from "@/db/schema/email";
import { events } from "@/db/schema/events";
import type { organizers } from "@/db/schema/organizers";

type Caller = { kind: "user" | "admin"; userId: string };
const state = vi.hoisted(() => {
  process.env.APP_ENV = "test";
  process.env.BETTER_AUTH_SECRET = "integration-event-claims-secret-of-32-chars!";
  process.env.CLOUDINARY_CLOUD_NAME = "demo";
  process.env.CLOUDINARY_API_KEY = "123";
  process.env.CLOUDINARY_API_SECRET = "secret";
  return {
    caller: { kind: "user", userId: "" } as Caller,
    failEnqueue: false,
    assets: new Map<string, Partial<CloudinaryAsset>>(),
  };
});
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ cookie: "hec.session_token=fixture" }),
}));
vi.mock("next/cache", () => ({ updateTag: vi.fn(), cacheTag: vi.fn(), cacheLife: vi.fn() }));
vi.mock("@/lib/auth/server", () => ({ auth: {} }));
vi.mock("@/lib/email/kick", () => ({ kickOutbox: vi.fn() }));
// Fails inside the decision's transaction, to prove the whole transfer rolls back.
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
vi.mock("@/lib/analytics/server", () => ({ trackServer: vi.fn() }));
vi.mock("@/lib/authz/session", async (original) => ({
  ...(await original<typeof SessionModule>()),
  readSession: async () => ({
    ok: true,
    value: { userId: state.caller.userId, role: state.caller.kind },
  }),
}));
// Cloudinary's admin API: what the account reports for each uploaded public ID.
vi.mock("@/lib/cloudinary/admin", () => ({
  getAsset: async (_credentials: unknown, publicId: string, type: string) => {
    const asset = state.assets.get(publicId);
    return asset && asset.type === type ? { public_id: publicId, ...asset } : null;
  },
  deleteAssets: vi.fn(),
}));
const database = createTestDatabase(inject("databaseName"));
vi.mock("@/db", () => ({
  get db() {
    return database.db;
  },
}));

const { submitClaimAction } = await import("@/features/claims/actions");
const { decideClaimAction } = await import("@/features/claims/review-actions");
const { openClaimEvidence } = await import("@/features/claims/evidence");
const { cancelEventAction } = await import("@/features/events/lifecycle-actions");
const { requireEventAccess } = await import("@/lib/authz");
const { countAdminQueues } = await import("@/lib/admin/queues");
const { updateTag } = await import("next/cache");

const MESSAGE = "Nous sommes l'équipe de production de cette soirée.";
let admin: Awaited<ReturnType<typeof createUser>>;

beforeEach(async () => {
  await database.reset();
  state.assets.clear();
  state.failEnqueue = false;
  vi.mocked(updateTag).mockClear();
  admin = await createUser(database.db, { role: "admin" });
  state.caller = { kind: "admin", userId: admin.id };
});
afterAll(() => database.close());

/** A signed-up person with a completed profile, optionally owning an organizer record. */
async function claimant(status: (typeof organizers.$inferInsert)["status"] | null = "approved") {
  const person = await createUser(database.db, { profileCompletedAt: new Date(), locale: "fr" });
  const organizer = status
    ? await createOrganizer(database.db, {
        ownerUserId: person.id,
        status,
        name: "Riyadh Stage Co.",
      })
    : null;
  return { person, organizer };
}
async function seeded(overrides: Partial<typeof events.$inferInsert> = {}) {
  return createEvent(
    database.db,
    {
      createdBy: admin.id,
      organizerId: null,
      sourceLabel: "Site du théâtre",
      status: "published",
      ctaMode: "external_link",
      ctaUrl: "https://theatre.example.org",
      ...overrides,
    },
    { translations: [{ locale: "fr", title: "Soirée au grand théâtre" }] },
  );
}
function evidence(ownerId: string) {
  const folder = "dev/private_document";
  const publicId = `${folder}/${createUploadName(folder, ownerId, "secret")}`;
  state.assets.set(publicId, {
    type: "authenticated",
    resource_type: "image",
    asset_folder: "dev/private_document",
    format: "pdf",
    bytes: 200_000,
  });
  return publicId;
}
const claim = (userId: string, input: Record<string, unknown>) => {
  state.caller = { kind: "user", userId };
  return submitClaimAction({ message: MESSAGE, ...input }, "fr");
};
const claims = () => database.db.select().from(eventClaims);

describe("sending a claim", () => {
  test("an approved organizer claims an added event, with evidence; audited and emailed", async () => {
    const { person, organizer } = await claimant("approved");
    const event = await seeded();
    const evidencePublicId = evidence(person.id);
    const result = await claim(person.id, { eventId: event.id, evidencePublicId });
    expect(result).toMatchObject({ ok: true });
    expect(await claims()).toMatchObject([
      {
        eventId: event.id,
        organizerId: organizer?.id,
        status: "pending",
        message: MESSAGE,
        evidencePublicId,
        evidenceFormat: "pdf",
        submittedBy: person.id,
      },
    ]);
    const [audit] = await database.db
      .select()
      .from(auditLog)
      .where(eq(auditLog.action, "claim.submitted"));
    expect(audit).toMatchObject({ actorId: person.id, metadata: { relatedId: event.id } });
    const [mail] = await database.db.select().from(emailOutbox);
    expect(mail).toMatchObject({
      template: "claim-received",
      toAddress: person.email,
      payload: { eventTitle: "Soirée au grand théâtre", organizerApproved: true },
    });
    // The event itself is unchanged until an administrator decides.
    const [after] = await database.db.select().from(events).where(eq(events.id, event.id));
    expect(after).toMatchObject({ organizerId: null, ctaMode: "external_link" });
  });

  test("a pending application can claim; the claim waits for its approval", async () => {
    const { person } = await claimant("pending");
    const event = await seeded();
    expect(await claim(person.id, { eventId: event.id })).toMatchObject({ ok: true });
    const [mail] = await database.db.select().from(emailOutbox);
    expect(mail?.payload).toMatchObject({ organizerApproved: false });
  });

  test("one pending claim per organizer per event", async () => {
    const { person } = await claimant();
    const event = await seeded();
    expect(await claim(person.id, { eventId: event.id })).toMatchObject({ ok: true });
    expect(await claim(person.id, { eventId: event.id })).toMatchObject({
      ok: false,
      error: { code: "CLAIM_PENDING" },
    });
    // Another organizer may claim the same event.
    const other = await claimant();
    expect(await claim(other.person.id, { eventId: event.id })).toMatchObject({ ok: true });
    expect(await claims()).toHaveLength(2);
  });

  test("a claim on a non-seeded, already claimed or unpublished event is refused", async () => {
    const { person, organizer } = await claimant();
    const owner = await claimant();
    const ownersEvent = await createEvent(database.db, {
      organizerId: owner.organizer?.id ?? null,
      createdBy: owner.person.id,
      sourceLabel: null,
      status: "published",
    });
    const claimed = await seeded({ organizerId: owner.organizer?.id ?? null });
    const draft = await seeded({ status: "draft" });
    for (const target of [ownersEvent, claimed, draft])
      expect(await claim(person.id, { eventId: target.id })).toMatchObject({
        ok: false,
        error: { code: "EVENT_NOT_CLAIMABLE" },
      });
    expect(organizer).not.toBeNull();
    expect(await claims()).toHaveLength(0);
    expect(await database.db.select().from(emailOutbox)).toHaveLength(0);
  });

  test("it needs an organizer record that is not refused, and a completed profile", async () => {
    const event = await seeded();
    const none = await claimant(null);
    expect(await claim(none.person.id, { eventId: event.id })).toMatchObject({
      ok: false,
      error: { code: "ORGANIZER_REQUIRED" },
    });
    const rejected = await claimant("rejected");
    expect(await claim(rejected.person.id, { eventId: event.id })).toMatchObject({
      ok: false,
      error: { code: "ORGANIZER_REQUIRED" },
    });
    const suspended = await claimant("suspended");
    expect(await claim(suspended.person.id, { eventId: event.id })).toMatchObject({
      ok: false,
      error: { code: "ORGANIZER_NOT_APPROVED" },
    });
    const incomplete = await createUser(database.db);
    await createOrganizer(database.db, { ownerUserId: incomplete.id });
    expect(await claim(incomplete.id, { eventId: event.id })).toMatchObject({
      ok: false,
      error: { code: "FORBIDDEN" },
    });
    expect(await claims()).toHaveLength(0);
  });

  test("evidence that is not this environment's private upload is refused", async () => {
    const { person } = await claimant();
    const event = await seeded();
    const result = await claim(person.id, {
      eventId: event.id,
      evidencePublicId: "dev/private_document/never-uploaded",
    });
    expect(result.ok).toBe(false);
    expect(
      await database.db
        .select()
        .from(eventClaims)
        .where(and(eq(eventClaims.eventId, event.id))),
    ).toHaveLength(0);
  });
});

describe("deciding a claim", () => {
  const asAdmin = () => {
    state.caller = { kind: "admin", userId: admin.id };
  };
  const decide = (input: Record<string, unknown>) => {
    asAdmin();
    return decideClaimAction(input, "fr");
  };
  async function contested() {
    const winner = await claimant("approved");
    const loser = await claimant("pending");
    const event = await seeded();
    expect(await claim(winner.person.id, { eventId: event.id })).toMatchObject({ ok: true });
    expect(await claim(loser.person.id, { eventId: event.id })).toMatchObject({ ok: true });
    const rows = await claims();
    const won = rows.find((row) => row.organizerId === winner.organizer?.id);
    const lost = rows.find((row) => row.organizerId === loser.organizer?.id);
    if (!won || !lost || !winner.organizer) throw new Error("Claims were not created");
    await database.db.delete(emailOutbox);
    return { event, winner: { ...winner, organizer: winner.organizer }, loser, won, lost };
  }
  const audits = (action: string) =>
    database.db.select().from(auditLog).where(eq(auditLog.action, action));

  test("only an administrator decides", async () => {
    const { winner, won } = await contested();
    state.caller = { kind: "user", userId: winner.person.id };
    expect(await decideClaimAction({ claimId: won.id, decision: "approve" }, "fr")).toMatchObject({
      ok: false,
      error: { code: "FORBIDDEN" },
    });
    expect((await claims()).every((row) => row.status === "pending")).toBe(true);
  });

  test("approval transfers the event, refuses competing claims and audits it all", async () => {
    const { event, winner, won, lost } = await contested();
    // Before the transfer, the claimant does not manage the event.
    state.caller = { kind: "user", userId: winner.person.id };
    expect(await requireEventAccess(event.id, "manage")).toMatchObject({
      ok: false,
      code: "FORBIDDEN",
    });

    expect(await decide({ claimId: won.id, decision: "approve" })).toMatchObject({ ok: true });
    const [after] = await database.db.select().from(events).where(eq(events.id, event.id));
    expect(after).toMatchObject({
      organizerId: winner.organizer.id,
      // The source line stays as history; the button is kept unless the admin switches it.
      sourceLabel: "Site du théâtre",
      ctaMode: "external_link",
      ctaUrl: "https://theatre.example.org",
    });
    const decided = await claims();
    expect(decided.find((row) => row.id === won.id)).toMatchObject({
      status: "approved",
      decidedBy: admin.id,
    });
    expect(decided.find((row) => row.id === lost.id)).toMatchObject({
      status: "rejected",
      decidedBy: admin.id,
      decisionReason: null,
    });
    expect(await audits("claim.approved")).toMatchObject([
      { entityId: won.id, metadata: { relatedId: event.id } },
    ]);
    expect(await audits("claim.superseded")).toMatchObject([
      { entityId: lost.id, metadata: { relatedId: won.id } },
    ]);
    // The former state is recoverable: no organizer before, and the previous button.
    expect(await audits("event.claimed")).toMatchObject([
      {
        entityType: "event",
        entityId: event.id,
        metadata: { relatedId: winner.organizer.id, from: "external_link", to: "external_link" },
      },
    ]);
    const mails = await database.db.select().from(emailOutbox);
    expect(mails.map((mail) => mail.template).sort()).toEqual(["claim-approved", "claim-rejected"]);
    expect(mails.find((mail) => mail.template === "claim-rejected")?.payload).toMatchObject({
      reason: null,
    });
    expect(updateTag).toHaveBeenCalled();

    // After the transfer, the organizer manages it like an event they created.
    state.caller = { kind: "user", userId: winner.person.id };
    expect(await requireEventAccess(event.id, "manage")).toMatchObject({ ok: true });
    expect(
      await cancelEventAction(
        { eventId: event.id, reason: "Salle indisponible.", confirm: true },
        "fr",
      ),
    ).toMatchObject({ ok: true, data: { status: "cancelled" } });
    // …and the platform no longer edits it as an added event.
    asAdmin();
    expect(await requireEventAccess(event.id, "manage")).toMatchObject({ ok: false });
  });

  test("approval can switch the main button to registration", async () => {
    const { event, won } = await contested();
    expect(
      await decide({ claimId: won.id, decision: "approve", switchToRegister: "true" }),
    ).toMatchObject({ ok: true });
    const [after] = await database.db.select().from(events).where(eq(events.id, event.id));
    expect(after).toMatchObject({ ctaMode: "register", ctaUrl: null });
    expect((await audits("event.claimed"))[0]?.metadata).toMatchObject({
      from: "external_link",
      to: "register",
    });
  });

  test("the transfer is atomic: a failure leaves the event and every claim unchanged", async () => {
    const { event, won } = await contested();
    state.failEnqueue = true;
    expect(await decide({ claimId: won.id, decision: "approve" })).toMatchObject({
      ok: false,
      error: { code: "UNEXPECTED" },
    });
    const [after] = await database.db.select().from(events).where(eq(events.id, event.id));
    expect(after?.organizerId).toBeNull();
    expect((await claims()).every((row) => row.status === "pending")).toBe(true);
    expect(
      await database.db.select().from(auditLog).where(eq(auditLog.action, "event.claimed")),
    ).toHaveLength(0);
  });

  test("a pending organizer's claim waits; a decided claim cannot be decided again", async () => {
    const { lost, won } = await contested();
    expect(await decide({ claimId: lost.id, decision: "approve" })).toMatchObject({
      ok: false,
      error: { code: "ORGANIZER_NOT_APPROVED" },
    });
    expect(await decide({ claimId: won.id, decision: "approve" })).toMatchObject({ ok: true });
    expect(
      await decide({ claimId: won.id, decision: "reject", reason: "Erreur de saisie." }),
    ).toMatchObject({
      ok: false,
      error: { code: "INVALID_TRANSITION" },
    });
  });

  test("a refusal needs a reason, which is audited and emailed", async () => {
    const { event, won } = await contested();
    const missing = await decide({ claimId: won.id, decision: "reject", reason: "" });
    expect(missing).toMatchObject({ ok: false, error: { code: "VALIDATION_FAILED" } });
    expect(
      await decide({ claimId: won.id, decision: "reject", reason: "Aucun lien vérifiable." }),
    ).toMatchObject({ ok: true });
    const [after] = await database.db.select().from(events).where(eq(events.id, event.id));
    expect(after?.organizerId).toBeNull();
    expect(await audits("claim.rejected")).toMatchObject([
      { entityId: won.id, metadata: { relatedId: event.id, reason: "Aucun lien vérifiable." } },
    ]);
    const [mail] = await database.db.select().from(emailOutbox);
    expect(mail).toMatchObject({
      template: "claim-rejected",
      payload: { reason: "Aucun lien vérifiable." },
    });
  });

  test("pending claims are an admin queue; evidence opens for administrators only, audited", async () => {
    const { person } = await claimant();
    const event = await seeded();
    const evidencePublicId = evidence(person.id);
    await claim(person.id, { eventId: event.id, evidencePublicId });
    const queues = await countAdminQueues(database.db);
    expect(queues.find((queue) => queue.key === "claims")).toMatchObject({
      count: 1,
      path: "/admin/events",
    });
    const [row] = await claims();
    if (!row) throw new Error("Claim was not created");
    state.caller = { kind: "user", userId: person.id };
    expect(await openClaimEvidence(row.id)).toMatchObject({ ok: false, code: "FORBIDDEN" });
    asAdmin();
    const opened = await openClaimEvidence(row.id);
    if (!opened.ok) throw new Error(opened.code);
    expect(new URL(opened.value).searchParams.get("public_id")).toBe(evidencePublicId);
    expect(await audits("claim_evidence.viewed")).toMatchObject([
      { actorId: admin.id, entityId: row.id, metadata: { relatedId: event.id } },
    ]);
  });
});
