import { and, eq } from "drizzle-orm";
import type * as SessionModule from "@/lib/authz/session";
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

const MESSAGE = "Nous sommes l'équipe de production de cette soirée.";
let admin: Awaited<ReturnType<typeof createUser>>;

beforeEach(async () => {
  await database.reset();
  state.assets.clear();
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
function evidence(name: string) {
  const publicId = `dev/private_document/${name}`;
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
    const result = await claim(person.id, {
      eventId: event.id,
      evidencePublicId: evidence("contrat-salle"),
    });
    expect(result).toMatchObject({ ok: true });
    expect(await claims()).toMatchObject([
      {
        eventId: event.id,
        organizerId: organizer?.id,
        status: "pending",
        message: MESSAGE,
        evidencePublicId: "dev/private_document/contrat-salle",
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
