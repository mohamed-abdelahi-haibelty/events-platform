import { eq } from "drizzle-orm";
import { afterAll, afterEach, beforeEach, describe, expect, inject, test, vi } from "vitest";

import { cardTemplates } from "@/db/schema/card-templates";
import { events } from "@/db/schema/events";
import { registrations } from "@/db/schema/registrations";
import type * as SessionModule from "@/lib/authz/session";
import { PRIVACY_POLICY_VERSION } from "@/lib/config";
import { publicEnv } from "@/lib/env";
import { parsePublicKeys, verifyToken } from "@/lib/qr/token";

import { createTestDatabase } from "../helpers/db";
import { createEvent, createOrganizer, createUser } from "../helpers/factories";

const state = vi.hoisted(() => {
  process.env.APP_ENV = "test";
  process.env.BETTER_AUTH_SECRET = "integration-registration-cards-secret-32ch";
  return { userId: "" };
});
vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ connection: async () => undefined }));
vi.mock("next-intl/server", () => ({ getTranslations: async () => (key: string) => key }));
vi.mock("@/lib/i18n/navigation", () => ({
  getPathname: ({
    locale,
    href,
  }: {
    locale: string;
    href: { pathname: string; params: Record<string, string> };
  }) =>
    `/${locale}${href.pathname.replace(/\[(\w+)\]/g, (_, key: string) => href.params[key] ?? "")}`,
}));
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
const { getCardByToken, listOwnCards } = await import("@/features/cards/queries");
const { seedCardTemplates } = await import("@/features/cards/seed");
const { GET } = await import("@/app/api/cards/[cardToken]/qr.png/route");
const { generateCardToken, generateQrNonce } =
  await import("@/features/registrations/lib/card-token");

const BEFORE = new Date("2026-11-20T09:00Z");
const db = database.db;

async function register(
  eventId: string,
  userId: string,
  overrides: Partial<typeof registrations.$inferInsert> = {},
) {
  const [row] = await db
    .insert(registrations)
    .values({
      eventId,
      userId,
      sharedProfile: { first_name: "سارة", last_name: "Al Harbi" },
      consentPolicyVersion: PRIVACY_POLICY_VERSION,
      consentedAt: BEFORE,
      cardToken: generateCardToken(),
      qrNonce: generateQrNonce(),
      createdBy: userId,
      ...overrides,
    })
    .returning();
  if (!row) throw new Error("Registration fixture was not inserted");
  return row;
}

async function fixture(qrEnabled: boolean) {
  const organizer = await createOrganizer(db, { name: "Comedy Pod", logoPublicId: null });
  const event = await createEvent(
    db,
    { organizerId: organizer.id, status: "published", qrEnabled, venueName: "Mukhraj 8" },
    { translations: [{ locale: "fr", title: "English Night" }] },
  );
  const person = await createUser(db);
  return { event, person, registration: await register(event.id, person.id) };
}

beforeEach(async () => {
  await database.reset();
  await seedCardTemplates(db);
  state.userId = "";
});
afterAll(() => database.close());

describe("standard template", () => {
  test("is seeded once, approved, with both logo slots", async () => {
    await seedCardTemplates(db);
    const rows = await db.select().from(cardTemplates);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ kind: "standard", status: "approved", organizerId: null });
    expect(rows[0]?.config.logoSlots).toEqual({ platform: true, organizer: true });
  });

  test("a second standard template is refused by the database", async () => {
    await expect(
      db.insert(cardTemplates).values({
        kind: "standard",
        name: "Other",
        config: {
          layout: "standard",
          palette: "citron",
          logoSlots: { platform: true, organizer: true },
        },
        status: "approved",
      }),
    ).rejects.toThrow();
  });
});

describe("getCardByToken", () => {
  test("returns the card by its token, with a signed QR when the event has the option", async () => {
    const { event, registration } = await fixture(true);
    const card = await getCardByToken(registration.cardToken, "fr", BEFORE);
    expect(card).toMatchObject({
      state: "valid",
      firstName: "سارة",
      lastName: "Al Harbi",
      organizer: { name: "Comedy Pod" },
      event: { title: "English Night", venue: "Mukhraj 8" },
      template: { logoSlots: { platform: true, organizer: true } },
    });
    const verified = await verifyToken(
      card?.qrToken,
      parsePublicKeys(publicEnv.NEXT_PUBLIC_QR_PUBLIC_KEYS),
    );
    expect(verified).toMatchObject({
      ok: true,
      payload: { registrationId: registration.id, eventId: event.id, nonce: registration.qrNonce },
    });
  });

  test("each registration gets its own QR", async () => {
    const { event, registration } = await fixture(true);
    const other = await register(event.id, (await createUser(db)).id);
    const [a, b] = await Promise.all([
      getCardByToken(registration.cardToken, "fr", BEFORE),
      getCardByToken(other.cardToken, "fr", BEFORE),
    ]);
    expect(a?.qrToken).toBeTruthy();
    expect(a?.qrToken).not.toBe(b?.qrToken);
  });

  test("no QR without the option; turning it on shows the QR on the next view", async () => {
    const { event, registration } = await fixture(false);
    expect(await getCardByToken(registration.cardToken, "fr", BEFORE)).toMatchObject({
      state: "no_qr",
      qrToken: null,
    });
    await db.update(events).set({ qrEnabled: true }).where(eq(events.id, event.id));
    expect((await getCardByToken(registration.cardToken, "fr", BEFORE))?.state).toBe("valid");
  });

  test("a cancelled registration's card shows no QR", async () => {
    const { registration } = await fixture(true);
    await db
      .update(registrations)
      .set({ status: "cancelled", cancelledAt: BEFORE })
      .where(eq(registrations.id, registration.id));
    expect(await getCardByToken(registration.cardToken, "fr", BEFORE)).toMatchObject({
      state: "cancelled",
      qrToken: null,
    });
  });

  test("an unknown or malformed token finds nothing", async () => {
    await fixture(true);
    expect(await getCardByToken(generateCardToken(), "fr", BEFORE)).toBeNull();
    expect(await getCardByToken("not a token", "fr", BEFORE)).toBeNull();
    expect(await getCardByToken("' or 1=1 --", "fr", BEFORE)).toBeNull();
  });

  test("the lookup is an index scan on the unique card token, never a table scan", async () => {
    const plan = await db.execute<{ "QUERY PLAN": string }>(
      `explain select id from registrations where card_token = 'AAAAAAAAAAAAAAAAAAAAAA'`,
    );
    const text = plan.rows.map((row) => row["QUERY PLAN"]).join("\n");
    expect(text).toMatch(/Index/);
    expect(text).not.toMatch(/Seq Scan/);
  });

  test("an approved custom template of the event is used; a draft one is not", async () => {
    const { event, registration } = await fixture(true);
    const [custom] = await db
      .insert(cardTemplates)
      .values({
        kind: "custom",
        organizerId: event.organizerId,
        name: "Custom",
        config: {
          layout: "standard",
          palette: "citron",
          logoSlots: { platform: false, organizer: true },
        },
        status: "draft",
      })
      .returning();
    await db.update(events).set({ cardTemplateId: custom?.id }).where(eq(events.id, event.id));
    // Draft: no approved template matches; the card falls back to the standard layout.
    expect(
      (await getCardByToken(registration.cardToken, "fr", BEFORE))?.template.logoSlots,
    ).toEqual({
      platform: true,
      organizer: true,
    });
    await db
      .update(cardTemplates)
      .set({ status: "approved", approvedBy: event.createdBy })
      .where(eq(cardTemplates.kind, "custom"));
    expect(
      (await getCardByToken(registration.cardToken, "fr", BEFORE))?.template.logoSlots,
    ).toEqual({
      platform: false,
      organizer: true,
    });
  });
});

describe("listOwnCards", () => {
  test("lists only the caller's cards, newest first; nothing without a session", async () => {
    const { event, person, registration } = await fixture(true);
    await register(event.id, (await createUser(db)).id);
    expect(await listOwnCards("fr")).toEqual([]);
    state.userId = person.id;
    const cards = await listOwnCards("fr");
    expect(cards).toEqual([
      expect.objectContaining({
        cardToken: registration.cardToken,
        status: "confirmed",
        title: "English Night",
      }),
    ]);
  });
});

describe("GET /api/cards/[cardToken]/qr.png", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(BEFORE);
  });
  afterEach(() => vi.useRealTimers());

  const fetchQr = (cardToken: string) =>
    GET(new Request(`http://localhost:3000/api/cards/${cardToken}/qr.png`), {
      params: Promise.resolve({ cardToken }),
    });

  test("serves a private PNG for a confirmed registration of a QR event", async () => {
    const { registration } = await fixture(true);
    const response = await fetchQr(registration.cardToken);
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("image/png");
    expect(response.headers.get("cache-control")).toMatch(/^private/);
    const bytes = new Uint8Array(await response.arrayBuffer());
    expect(Array.from(bytes.slice(1, 4))).toEqual([80, 78, 71]); // "PNG"
  });

  test("nothing for an event without the option, a cancelled registration or a wrong token", async () => {
    const plain = await fixture(false);
    expect((await fetchQr(plain.registration.cardToken)).status).toBe(404);

    const { registration } = await fixture(true);
    await db
      .update(registrations)
      .set({ status: "cancelled", cancelledAt: new Date() })
      .where(eq(registrations.id, registration.id));
    const cancelled = await fetchQr(registration.cardToken);
    expect(cancelled.status).toBe(404);
    expect(cancelled.headers.get("cache-control")).toBe("private, no-store");

    expect((await fetchQr(generateCardToken())).status).toBe(404);
    expect((await fetchQr("../../etc/passwd")).status).toBe(404);
  });
});
