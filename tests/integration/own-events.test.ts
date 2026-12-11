import type * as SessionModule from "@/lib/authz/session";
import { afterAll, beforeEach, expect, inject, test, vi } from "vitest";

import { createTestDatabase } from "../helpers/db";
import { createEvent, createOrganizer, createUser } from "../helpers/factories";

const state = vi.hoisted(() => {
  process.env.APP_ENV = "test";
  process.env.BETTER_AUTH_SECRET = "integration-own-events-secret-32-chars!";
  return { userId: "" };
});
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ cacheTag: () => undefined, cacheLife: () => undefined }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ cookie: "hec.session_token=fixture" }),
}));
vi.mock("@/lib/auth/server", () => ({ auth: {} }));
vi.mock("@/lib/authz/session", async (original) => ({
  ...(await original<typeof SessionModule>()),
  readSession: async () =>
    state.userId
      ? { ok: true, value: { userId: state.userId, role: "user" } }
      : { ok: false, code: "UNAUTHENTICATED" },
}));
const database = createTestDatabase(inject("databaseName"));
vi.mock("@/db", () => ({
  get db() {
    return database.db;
  },
}));
const { countOwnEvents, listOwnEvents } = await import("@/features/events/owner-queries");

const db = database.db;
afterAll(() => database.close());

const NOW = new Date("2026-12-08T12:00:00Z");
let organizerId: string;

beforeEach(async () => {
  await database.reset();
  const owner = await createUser(db);
  organizerId = (await createOrganizer(db, { ownerUserId: owner.id })).id;
  state.userId = owner.id;
});

function event(title: string, status: string, startsAt: string) {
  const start = new Date(startsAt);
  return createEvent(
    db,
    {
      organizerId,
      status: status as "draft",
      startsAt: start,
      endsAt: new Date(start.getTime() + 3 * 3_600_000),
    },
    { translations: [{ locale: "fr", title }] },
  );
}

const titles = (page: Awaited<ReturnType<typeof listOwnEvents>>) =>
  page.items.map((item) => item.title);

test("tabs: upcoming soonest first, drafts whatever their date, past latest first", async () => {
  await event("Concert lointain", "published", "2027-02-01T18:00Z");
  await event("Concert proche", "published", "2026-12-10T18:00Z");
  await event("Atelier annulé", "cancelled", "2026-12-20T18:00Z");
  // Ends at 13:00 today: still upcoming at noon.
  await event("Conférence du jour", "published", "2026-12-08T10:00Z");
  await event("Brouillon d'avril", "draft", "2027-04-01T18:00Z");
  await event("Fiche refusée", "rejected", "2026-11-01T18:00Z");
  await event("En vérification", "submitted", "2027-01-05T18:00Z");
  await event("Festival d'octobre", "published", "2026-10-01T18:00Z");
  await event("Salon archivé", "archived", "2027-03-01T18:00Z");

  const list = (view: "upcoming" | "drafts" | "past") =>
    listOwnEvents(organizerId, { view, status: null, q: null }, null, "fr", NOW);
  expect(titles(await list("upcoming"))).toEqual([
    "Conférence du jour",
    "Concert proche",
    "Atelier annulé",
    "Concert lointain",
  ]);
  expect(titles(await list("drafts"))).toEqual([
    "Brouillon d'avril",
    "En vérification",
    "Fiche refusée",
  ]);
  expect(titles(await list("past"))).toEqual(["Salon archivé", "Festival d'octobre"]);

  const counts = await countOwnEvents(organizerId, NOW);
  expect(counts).toMatchObject({ upcoming: 4, drafts: 3, past: 2, all: 9 });
  expect(counts.statuses.upcoming).toEqual({ published: 3, cancelled: 1 });
  expect(counts.statuses.past).toEqual({ published: 1, archived: 1 });
});

test("a tab narrows to one status and searches titles, wildcards taken literally", async () => {
  await event("Soirée jazz", "published", "2026-12-15T18:00Z");
  await event("Jazz annulé", "cancelled", "2026-12-16T18:00Z");
  await event("Remise 100% jeunes", "published", "2026-12-17T18:00Z");
  await event("Remise 10 jeunes", "published", "2026-12-18T18:00Z");

  const upcoming = { view: "upcoming" as const, status: null, q: null };
  expect(
    titles(await listOwnEvents(organizerId, { ...upcoming, q: "JAZZ" }, null, "fr", NOW)),
  ).toEqual(["Soirée jazz", "Jazz annulé"]);
  expect(
    titles(
      await listOwnEvents(
        organizerId,
        { ...upcoming, status: "cancelled", q: "jazz" },
        null,
        "fr",
        NOW,
      ),
    ),
  ).toEqual(["Jazz annulé"]);
  expect(
    titles(await listOwnEvents(organizerId, { ...upcoming, q: "100%" }, null, "fr", NOW)),
  ).toEqual(["Remise 100% jeunes"]);
});

test("a search without a tab finds titles in every tab, latest first, and counts them", async () => {
  await event("Atelier de décembre", "published", "2026-12-15T18:00Z");
  await event("Atelier d'octobre", "published", "2026-10-01T18:00Z");
  await event("Atelier à finir", "draft", "2027-02-01T18:00Z");
  await event("Concert", "published", "2026-12-20T18:00Z");

  const everywhere = { view: null, status: null, q: "atelier" };
  expect(titles(await listOwnEvents(organizerId, everywhere, null, "fr", NOW))).toEqual([
    "Atelier à finir",
    "Atelier de décembre",
    "Atelier d'octobre",
  ]);
  const counts = await countOwnEvents(organizerId, NOW, "atelier");
  expect(counts).toMatchObject({ upcoming: 1, drafts: 1, past: 1, all: 3 });
  expect((await countOwnEvents(organizerId, NOW)).all).toBe(4);
});

test("an upcoming page continues after the previous one, in date order", async () => {
  const { EVENT_AUTHORING } = await import("@/lib/config");
  const size = EVENT_AUTHORING.listPageSize;
  for (let index = 0; index <= size; index++)
    await event(
      `Séance ${String(index).padStart(2, "0")}`,
      "published",
      `2027-01-${String((index % 28) + 1).padStart(2, "0")}T${String(8 + Math.floor(index / 28)).padStart(2, "0")}:00Z`,
    );
  const query = { view: "upcoming" as const, status: null, q: null };
  const first = await listOwnEvents(organizerId, query, null, "fr", NOW);
  expect(first.items).toHaveLength(size);
  expect(first.next).not.toBeNull();
  const second = await listOwnEvents(organizerId, query, first.next, "fr", NOW);
  expect(second.items).toHaveLength(1);
  const all = [...first.items, ...second.items].map((item) => +item.startsAt);
  expect(all).toEqual([...all].sort((a, b) => a - b));
});
