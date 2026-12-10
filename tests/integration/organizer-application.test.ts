import { eq } from "drizzle-orm";
import type * as SessionModule from "@/lib/authz/session";
import { createUploadName } from "@/lib/cloudinary/upload-owner";
import type { CloudinaryAsset } from "@/lib/cloudinary/admin";
import { afterAll, beforeEach, expect, inject, test, vi } from "vitest";
import { createTestDatabase } from "../helpers/db";
import { createOrganizer, createUser } from "../helpers/factories";
import { auditLog } from "@/db/schema/audit";
import { emailOutbox } from "@/db/schema/email";
import { organizerDocuments, organizerNameRequests, organizers } from "@/db/schema/organizers";
import { cities } from "@/db/schema/taxonomy";

const state = vi.hoisted(() => {
  process.env.APP_ENV = "test";
  process.env.BETTER_AUTH_SECRET = "integration-organizer-secret-of-32-characters";
  process.env.CLOUDINARY_CLOUD_NAME = "demo";
  process.env.CLOUDINARY_API_KEY = "123";
  process.env.CLOUDINARY_API_SECRET = "secret";
  return {
    actor: { userId: "" },
    human: true,
    assets: new Map<string, Partial<CloudinaryAsset>>(),
  };
});
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ cookie: "hec.session_token=fixture" }),
}));
vi.mock("next/cache", () => ({ updateTag: vi.fn(), cacheTag: vi.fn(), cacheLife: vi.fn() }));
vi.mock("@/lib/auth/server", () => ({ auth: {} }));
vi.mock("@/lib/auth/bot-check", () => ({ passesBotCheck: async () => state.human }));
vi.mock("@/lib/email/kick", () => ({ kickOutbox: vi.fn() }));
vi.mock("@/lib/analytics/server", () => ({ trackServer: vi.fn() }));
vi.mock("@/lib/authz/session", async (original) => ({
  ...(await original<typeof SessionModule>()),
  readSession: async () => ({ ok: true, value: { userId: state.actor.userId, role: "user" } }),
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
const {
  submitOrganizerApplicationAction,
  updateOrganizerProfileAction,
  requestOrganizerNameChangeAction,
} = await import("@/features/organizers/actions");
const { updateTag } = await import("next/cache");

function privateDocument(format = "pdf", ownerId = state.actor.userId) {
  const folder = "dev/private_document";
  const publicId = `${folder}/${createUploadName(folder, ownerId, "secret")}`;
  state.assets.set(publicId, {
    type: "authenticated",
    resource_type: "image",
    asset_folder: "dev/private_document",
    format,
    bytes: 200_000,
  });
  return publicId;
}
function logo() {
  const folder = "dev/organizer_logo";
  const publicId = `${folder}/${createUploadName(folder, state.actor.userId, "secret")}`;
  state.assets.set(publicId, {
    type: "upload",
    resource_type: "image",
    asset_folder: "dev/organizer_logo",
    format: "webp",
    bytes: 20_000,
    width: 400,
    height: 400,
  });
  return publicId;
}

let cityId: string;
let applicant: Awaited<ReturnType<typeof createUser>>;
const application = (overrides: Record<string, unknown> = {}) => ({
  name: "Comedy Pod",
  organizationType: "association",
  description: "Scène de stand-up à Nouakchott, soirées en arabe et en français.",
  websiteUrl: "https://comedypod.example",
  contactEmail: "contact@comedypod.example",
  contactPhone: "22 12 34 56",
  cityId,
  logoPublicId: logo(),
  documents: [privateDocument()],
  declaration: true,
  turnstileToken: "token",
  ...overrides,
});
const submit = (input: unknown) => submitOrganizerApplicationAction(input, "fr");

beforeEach(async () => {
  await database.reset();
  state.assets.clear();
  state.human = true;
  const [city] = await database.db
    .insert(cities)
    .values({ slug: "nouakchott", nameFr: "Nouakchott", nameAr: "نواكشوط", nameEn: "Nouakchott" })
    .returning();
  if (!city) throw new Error("City fixture was not inserted");
  cityId = city.id;
  applicant = await createUser(database.db, {
    profileCompletedAt: new Date(),
    locale: "ar",
  });
  state.actor.userId = applicant.id;
});
afterAll(() => database.close());

test("an application, its documents, the audit row and the email are written together", async () => {
  const input = application();
  const result = await submit(input);
  expect(result).toMatchObject({ ok: true });
  const [organizer] = await database.db.select().from(organizers);
  expect(organizer).toMatchObject({
    ownerUserId: applicant.id,
    status: "pending",
    slug: "comedy-pod",
    organizationType: "association",
    cityId,
    contactPhone: "+22222123456",
    logoPublicId: input.logoPublicId,
  });
  expect(await database.db.select().from(organizerDocuments)).toEqual([
    expect.objectContaining({
      organizerId: organizer?.id,
      assetPublicId: input.documents[0],
      format: "pdf",
      kind: "supporting",
      uploadedBy: applicant.id,
    }),
  ]);
  expect(await database.db.select().from(auditLog)).toEqual([
    expect.objectContaining({
      action: "organizer.application_submitted",
      entityId: organizer?.id,
      metadata: { count: 1 },
    }),
  ]);
  expect(await database.db.select().from(emailOutbox)).toEqual([
    expect.objectContaining({
      template: "organizer-application-received",
      toAddress: applicant.email,
      locale: "ar",
      payload: { organizationName: "Comedy Pod" },
    }),
  ]);
});

test("nothing is written when a document cannot be stored with the application", async () => {
  // The document already belongs to another application: its insert fails after the
  // organizer row was written, so the whole transaction must roll back.
  const other = await createOrganizer(database.db);
  const taken = privateDocument();
  await database.db.insert(organizerDocuments).values({
    organizerId: other.id,
    assetPublicId: taken,
    format: "pdf",
    uploadedBy: other.ownerUserId,
  });
  const result = await submit(application({ documents: [taken] }));
  expect(result).toMatchObject({ ok: false, error: { code: "UNEXPECTED" } });
  expect(
    await database.db.select().from(organizers).where(eq(organizers.ownerUserId, applicant.id)),
  ).toEqual([]);
  expect(await database.db.select().from(organizerDocuments)).toHaveLength(1);
  expect(await database.db.select().from(emailOutbox)).toEqual([]);
  expect(await database.db.select().from(auditLog)).toEqual([]);
});

test("documents must be authenticated private assets of this environment", async () => {
  const publicCopy = privateDocument();
  state.assets.set(publicCopy, {
    type: "upload",
    resource_type: "image",
    asset_folder: "dev/private_document",
    format: "pdf",
    bytes: 1000,
  });
  for (const documents of [
    [publicCopy],
    [logo()],
    ["prod/private_document/other-environment"],
    ["https://res.cloudinary.com/demo/image/upload/x.pdf"],
  ])
    expect(await submit(application({ documents }))).toMatchObject({ ok: false });
  expect(await database.db.select().from(organizers)).toEqual([]);
  const stored = await submit(application());
  expect(stored).toMatchObject({ ok: true });
  for (const row of await database.db.select().from(organizerDocuments))
    expect(row.assetPublicId).toMatch(/^dev\/private_document\//);
});

test("a user cannot create a second organizer", async () => {
  expect(await submit(application())).toMatchObject({ ok: true });
  expect(await submit(application({ name: "Second Pod" }))).toMatchObject({
    ok: false,
    error: { code: "ORGANIZER_EXISTS" },
  });
  await database.db.update(organizers).set({ status: "approved" });
  expect(await submit(application({ name: "Third Pod" }))).toMatchObject({
    ok: false,
    error: { code: "ORGANIZER_EXISTS" },
  });
  expect(await database.db.select().from(organizers)).toHaveLength(1);
});

test("concurrent first submissions create one organizer", async () => {
  const results = await Promise.all([submit(application()), submit(application())]);
  expect(results.filter((result) => result.ok)).toHaveLength(1);
  expect(await database.db.select().from(organizers)).toHaveLength(1);
});

test("a rejected application is edited and resubmitted as pending", async () => {
  const input = application();
  expect(await submit(input)).toMatchObject({ ok: true });
  await database.db
    .update(organizers)
    .set({ status: "rejected", decisionReason: "Document illisible", reviewedAt: new Date() });
  const replacement = privateDocument();
  const result = await submit(
    application({
      name: "Comedy Pod Nouakchott",
      documents: [input.documents[0], replacement],
    }),
  );
  expect(result).toMatchObject({ ok: true });
  const [organizer] = await database.db.select().from(organizers);
  expect(organizer).toMatchObject({
    status: "pending",
    decisionReason: null,
    reviewedAt: null,
    name: "Comedy Pod Nouakchott",
    slug: "comedy-pod-nouakchott",
  });
  expect(
    (await database.db.select().from(organizerDocuments)).map((row) => row.assetPublicId).sort(),
  ).toEqual([...input.documents, replacement].sort());
  expect((await database.db.select().from(auditLog)).map((row) => row.action)).toContain(
    "organizer.application_resubmitted",
  );
  expect(await database.db.select().from(emailOutbox)).toHaveLength(2);
});

test("the bot check and a completed profile are required", async () => {
  state.human = false;
  expect(await submit(application())).toMatchObject({ error: { code: "BOT_CHECK_FAILED" } });
  state.human = true;
  const incomplete = await createUser(database.db);
  state.actor.userId = incomplete.id;
  expect(await submit(application())).toMatchObject({ error: { code: "FORBIDDEN" } });
  expect(await database.db.select().from(organizers)).toEqual([]);
});

test("submissions are rate limited per user", async () => {
  await database.db.update(organizers).set({ status: "approved" });
  const outcomes = [];
  for (let i = 0; i < 6; i += 1) outcomes.push(await submit(application({ cityId: "x" })));
  // Invalid input is refused before the limiter; valid submissions consume it.
  expect(outcomes.every((outcome) => !outcome.ok)).toBe(true);
  const limited = [];
  for (let i = 0; i < 6; i += 1) limited.push(await submit(application()));
  expect(limited.at(-1)).toMatchObject({ error: { code: "RATE_LIMITED" } });
});

const profile = (organizerId: string, overrides: Record<string, unknown> = {}) => {
  const { documents, declaration, turnstileToken, ...fields } = application(overrides);
  expect(documents && declaration && turnstileToken).toBeTruthy();
  return { ...fields, organizerId };
};

test("an approved owner edits the public profile, never the verified name; tags expire", async () => {
  const own = await createOrganizer(database.db, {
    ownerUserId: applicant.id,
    name: "Pod",
    slug: "pod",
  });
  const result = await updateOrganizerProfileAction(
    profile(own.id, { name: "Pod Renamed", websiteUrl: "https://pod.example" }),
    "fr",
  );
  expect(result).toMatchObject({ ok: true });
  const [saved] = await database.db.select().from(organizers).where(eq(organizers.id, own.id));
  expect(saved).toMatchObject({
    name: "Pod",
    slug: "pod",
    cityId,
    websiteUrl: "https://pod.example",
  });
  expect(await database.db.select().from(auditLog)).toEqual([]);
  expect(vi.mocked(updateTag).mock.calls.flat()).toEqual(
    expect.arrayContaining([`organizer:${own.id}`, "organizer-slug:pod", "organizers:list"]),
  );
});

test("an owner cannot edit another user's organizer, nor a non-approved own one", async () => {
  const other = await createOrganizer(database.db, { name: "Autre" });
  expect(await updateOrganizerProfileAction(profile(other.id), "fr")).toMatchObject({
    error: { code: "FORBIDDEN" },
  });
  const own = await createOrganizer(database.db, {
    ownerUserId: applicant.id,
    status: "pending",
  });
  expect(await updateOrganizerProfileAction(profile(own.id), "fr")).toMatchObject({
    error: { code: "FORBIDDEN" },
  });
  const [untouched] = await database.db
    .select()
    .from(organizers)
    .where(eq(organizers.id, other.id));
  expect(untouched?.name).toBe("Autre");
});

test("an authenticated private upload issued to another user cannot be attached", async () => {
  const other = await createUser(database.db);
  const result = await submit(application({ documents: [privateDocument("pdf", other.id)] }));
  expect(result).toMatchObject({ ok: false, error: { code: "FORBIDDEN" } });
  expect(await database.db.select().from(organizerDocuments)).toEqual([]);
});

test("a verified owner asks for a new name: it waits, audited, and the name stays", async () => {
  const own = await createOrganizer(database.db, { ownerUserId: applicant.id, name: "Pod" });
  const request = (name: string) =>
    requestOrganizerNameChangeAction(
      { organizerId: own.id, name, reason: "Nouveau nom officiel." },
      "fr",
    );

  expect(await request("  pod ")).toMatchObject({
    ok: false,
    error: { code: "ORGANIZER_NAME_UNCHANGED" },
  });
  const sent = await request("Pod Nouakchott");
  expect(sent).toMatchObject({ ok: true });
  expect(await request("Pod Mauritanie")).toMatchObject({
    ok: false,
    error: { code: "ORGANIZER_NAME_PENDING" },
  });

  const [kept] = await database.db.select().from(organizers).where(eq(organizers.id, own.id));
  expect(kept?.name).toBe("Pod");
  expect(await database.db.select().from(organizerNameRequests)).toEqual([
    expect.objectContaining({
      organizerId: own.id,
      name: "Pod Nouakchott",
      reason: "Nouveau nom officiel.",
      status: "pending",
      requestedBy: applicant.id,
      decidedAt: null,
    }),
  ]);
  expect(await database.db.select().from(auditLog)).toEqual([
    expect.objectContaining({
      action: "organizer.name_change_requested",
      entityId: own.id,
      metadata: { relatedId: sent.ok ? sent.data.requestId : "" },
    }),
  ]);
});

test("only the owner of an approved organizer can ask for a new name", async () => {
  const other = await createOrganizer(database.db, { name: "Autre" });
  const pending = await createOrganizer(database.db, {
    ownerUserId: applicant.id,
    status: "pending",
  });
  for (const organizerId of [other.id, pending.id])
    expect(
      await requestOrganizerNameChangeAction(
        { organizerId, name: "Nouveau", reason: "Raison." },
        "fr",
      ),
    ).toMatchObject({ ok: false, error: { code: "FORBIDDEN" } });
  expect(await database.db.select().from(organizerNameRequests)).toEqual([]);
});
