import { eq } from "drizzle-orm";
import type * as SessionModule from "@/lib/authz/session";
import { afterAll, beforeEach, describe, expect, inject, test, vi } from "vitest";
import { createTestDatabase } from "../helpers/db";
import { createEvent, createOrganizer, createUser } from "../helpers/factories";
import { eventQuestions } from "@/db/schema/questions";
import { registrations } from "@/db/schema/registrations";

const state = vi.hoisted(() => {
  process.env.APP_ENV = "test";
  process.env.BETTER_AUTH_SECRET = "integration-questions-secret-of-32-characters";
  return { actor: { userId: "" } };
});
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ cookie: "hec.session_token=fixture" }),
}));
vi.mock("next/cache", () => ({ updateTag: vi.fn(), cacheTag: vi.fn(), cacheLife: vi.fn() }));
vi.mock("@/lib/auth/server", () => ({ auth: {} }));
vi.mock("@/lib/analytics/server", () => ({ trackServer: vi.fn() }));
vi.mock("@/lib/authz/session", async (original) => ({
  ...(await original<typeof SessionModule>()),
  readSession: async () => ({ ok: true, value: { userId: state.actor.userId, role: "user" } }),
}));
const database = createTestDatabase(inject("databaseName"));
vi.mock("@/db", () => ({
  get db() {
    return database.db;
  },
}));
const { saveEventDraftAction } = await import("@/features/events/actions");
const { duplicateEventAction } = await import("@/features/events/lifecycle-actions");
const { getQuestionsForOwner } = await import("@/features/events/queries");

const LEVEL = "0190b000-0000-7000-8000-000000000001";
const FIELD = "0190b000-0000-7000-8000-000000000002";
const OPTION = {
  l1: "0190b000-0000-7000-8000-0000000000a1",
  l2: "0190b000-0000-7000-8000-0000000000a2",
  l3: "0190b000-0000-7000-8000-0000000000a3",
};

let organizer: Awaited<ReturnType<typeof createOrganizer>>;
let eventId: string;

beforeEach(async () => {
  await database.reset();
  organizer = await createOrganizer(database.db);
  state.actor.userId = organizer.ownerUserId;
  const event = await createEvent(database.db, {
    organizerId: organizer.id,
    sourceLabel: null,
    createdBy: organizer.ownerUserId,
    status: "draft",
  });
  eventId = event.id;
});
afterAll(() => database.close());

type Question = {
  id: string;
  kind: string;
  label: Record<string, string>;
  options?: { id: string; label: Record<string, string> }[];
  isRequired: string;
  archived: string;
};
const level = (overrides: Partial<Question> = {}): Question => ({
  id: LEVEL,
  kind: "single_choice",
  label: { fr: "Niveau d'études" },
  options: [
    { id: OPTION.l1, label: { fr: "Licence 1" } },
    { id: OPTION.l2, label: { fr: "Licence 2" } },
  ],
  isRequired: "true",
  archived: "false",
  ...overrides,
});
const field = (overrides: Partial<Question> = {}): Question => ({
  id: FIELD,
  kind: "short_text",
  label: { fr: "Filière" },
  isRequired: "false",
  archived: "false",
  ...overrides,
});
const save = (questions: Question[], profileFields: Record<string, string> = {}, id = eventId) =>
  saveEventDraftAction(
    { step: "questions", eventId: id, contentLocale: "fr", profileFields, questions },
    "fr",
  );
const rows = () =>
  database.db
    .select()
    .from(eventQuestions)
    .where(eq(eventQuestions.eventId, eventId))
    .orderBy(eventQuestions.position);
// "People registered" means any registration row: a cancelled one keeps its answers too.
const registered = async () => {
  const person = await createUser(database.db);
  await database.db.insert(registrations).values({
    eventId,
    userId: person.id,
    status: "cancelled",
    cancelledAt: new Date(),
    sharedProfile: { first_name: "Aïcha", last_name: "Mint Ahmed" },
    consentPolicyVersion: "0.1",
    consentedAt: new Date(),
    cardToken: `token-${person.id}`,
    qrNonce: "nonce",
    createdBy: person.id,
  });
};

describe("saving the questions step", () => {
  test("stores profile fields first, then the questions in order", async () => {
    const result = await save([field(), level()], { phone: "true", email: "true", city: "false" });
    expect(result.ok).toBe(true);
    expect(await getQuestionsForOwner(eventId)).toEqual([
      { id: expect.any(String), kind: "profile", profileField: "email" },
      { id: expect.any(String), kind: "profile", profileField: "phone" },
      expect.objectContaining({ id: FIELD, kind: "short_text", isRequired: false, options: [] }),
      expect.objectContaining({ id: LEVEL, kind: "single_choice", isRequired: true }),
    ]);
    expect((await rows()).map((row) => row.position)).toEqual([0, 1, 2, 3]);
  });

  test("before registrations, anything may change, including removal", async () => {
    await save([level(), field()], { phone: "true" });
    expect((await save([field({ kind: "long_text", isRequired: "true" })])).ok).toBe(true);
    expect(await rows()).toEqual([
      expect.objectContaining({ id: FIELD, kind: "long_text", isRequired: true }),
    ]);
  });

  test("refuses invalid lists (missing label, too few options)", async () => {
    const result = await save([level({ label: { ar: "المستوى" }, options: [] })]);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe("VALIDATION_FAILED");
    expect(Object.keys(result.error.fields ?? {})).toEqual([
      "questions.0.label.fr",
      "questions.0.options",
    ]);
  });
});

describe("once people registered", () => {
  beforeEach(async () => {
    await save([level(), field()], { phone: "true" });
    await registered();
  });

  test("labels, options added and optional questions are accepted", async () => {
    const options = [
      { id: OPTION.l1, label: { fr: "L1", ar: "ل1" } },
      { id: OPTION.l2, label: { fr: "L2" } },
      { id: OPTION.l3, label: { fr: "L3" } },
    ];
    const added = field({ id: "0190b000-0000-7000-8000-000000000003", label: { fr: "Ville" } });
    expect((await save([level({ options }), field(), added], { phone: "true" })).ok).toBe(true);
    expect(await rows()).toHaveLength(4);
  });

  test.each([
    ["removing a question", () => [level()]],
    ["changing a kind", () => [level({ kind: "multiple_choice" }), field()]],
    [
      "removing an option",
      () => [
        level({
          options: [
            { id: OPTION.l1, label: { fr: "Licence 1" } },
            { id: OPTION.l3, label: { fr: "Licence 3" } },
          ],
        }),
        field(),
      ],
    ],
    ["making a question required", () => [level(), field({ isRequired: "true" })]],
    [
      "adding a required question",
      () => [
        level(),
        field(),
        field({ id: "0190b000-0000-7000-8000-000000000004", isRequired: "true" }),
      ],
    ],
  ])("refuses %s and keeps the saved questions", async (_, questions) => {
    const before = await rows();
    const result = await save(questions());
    expect(result.ok ? null : result.error.code).toBe("QUESTION_CHANGE_REFUSED");
    expect(await rows()).toEqual(before);
  });

  test("archiving keeps the question and its date", async () => {
    expect((await save([level({ archived: "true" }), field()], { phone: "true" })).ok).toBe(true);
    const archived = (await rows()).find((row) => row.id === LEVEL);
    expect(archived?.archivedAt).toBeInstanceOf(Date);
    expect((await save([level({ archived: "true" }), field()], { phone: "true" })).ok).toBe(true);
    const again = (await rows()).find((row) => row.id === LEVEL);
    expect(again?.archivedAt).toEqual(archived?.archivedAt);
  });
});

describe("access", () => {
  test("another organizer can neither read nor edit the questions", async () => {
    await save([field()]);
    const other = await createOrganizer(database.db);
    state.actor.userId = other.ownerUserId;
    const result = await save([field({ label: { fr: "Volé" } })]);
    expect(result.ok ? null : result.error.code).toBe("FORBIDDEN");
    await expect(getQuestionsForOwner(eventId)).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect((await rows())[0]?.label).toEqual({ fr: "Filière" });
  });

  test("a question id of another event is refused", async () => {
    const other = await createEvent(database.db, {
      organizerId: organizer.id,
      sourceLabel: null,
      createdBy: organizer.ownerUserId,
    });
    await save([field()], {}, other.id);
    const result = await save([field()]);
    expect(result.ok ? null : result.error.code).toBe("VALIDATION_FAILED");
  });
});

test("a duplicated event asks the same questions, without the archived ones", async () => {
  await save([level(), field()], { email: "true" });
  await registered();
  await save([level({ archived: "true" }), field()], { email: "true" });
  const result = await duplicateEventAction({ eventId }, "fr");
  if (!result.ok) throw new Error(result.error.code);
  const copy = await getQuestionsForOwner(result.data.eventId);
  expect(copy).toEqual([
    expect.objectContaining({ kind: "profile", profileField: "email" }),
    expect.objectContaining({ kind: "short_text", label: { fr: "Filière" } }),
  ]);
  expect(copy.map((question) => question.id)).not.toContain(FIELD);
});
