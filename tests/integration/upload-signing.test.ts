import { eq } from "drizzle-orm";
import { user } from "@/db/schema/auth";
import { events } from "@/db/schema/events";
import { afterAll, beforeEach, expect, inject, test, vi } from "vitest";

import { createTestDatabase } from "../helpers/db";
import { createAuth } from "@/lib/auth/create-auth";
import { readSession } from "@/lib/authz/session";
import { handleSignRequest } from "@/lib/cloudinary/sign-request";
import { signUpload } from "@/lib/cloudinary/signature";
import { MEDIA } from "@/lib/config";
import { ownsCustomCardEvent } from "@/features/cards/artwork-access";
import { createEvent, createOrganizer } from "../helpers/factories";
import { consumeRateLimit, rateLimitKey } from "@/lib/rate-limit";

vi.mock("server-only", () => ({}));
const database = createTestDatabase(inject("databaseName"));
const codes = new Map<string, string>();
const auth = createAuth(database.db, {
  secret: "integration-upload-secret-of-at-least-32-characters",
  baseURL: "https://example.test",
  sendCode: async (email, code) => {
    codes.set(email, code);
  },
});
beforeEach(() => database.reset());
afterAll(() => database.close());

const credentials = { cloudName: "demo", apiKey: "123", apiSecret: "secret" };
const now = new Date("2026-11-14T10:00:00Z");

async function sessionHeaders(email?: string) {
  if (!email) return new Headers();
  await auth.api.sendVerificationOTP({ body: { email, type: "sign-in" } });
  const response = await auth.api.signInEmailOTP({
    body: { email, otp: codes.get(email) ?? "" },
    asResponse: true,
  });
  return new Headers({
    cookie: response.headers
      .getSetCookie()
      .map((value) => value.split(";")[0])
      .join("; "),
  });
}

async function sign(
  headers: Headers,
  body: unknown = { kind: "event_cover", type: "image/jpeg", size: 300_000 },
) {
  const sign = vi.fn((kind: unknown, userId: string) =>
    signUpload(kind, { appEnv: "production", credentials, now, userId }),
  );
  const response = await handleSignRequest(
    new Request("https://example.test/api/uploads/sign", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
    {
      actor: await readSession(auth, database.db, headers),
      message: (code) => code,
      consume: (userId) =>
        consumeRateLimit(
          database.db,
          rateLimitKey("upload-sign", userId, "rate-secret"),
          MEDIA.signaturesPerHour,
          3600,
          now,
        ),
      sign,
      canUploadArtwork: (userId) => ownsCustomCardEvent(database.db, userId),
    },
  );
  return { response, sign };
}

test("anonymous callers are refused before anything is signed or counted", async () => {
  const { response, sign: signer } = await sign(await sessionHeaders());
  expect(response.status).toBe(401);
  expect(await response.json()).toEqual({
    error: { code: "UNAUTHENTICATED", message: "UNAUTHENTICATED" },
  });
  expect(signer).not.toHaveBeenCalled();
  expect(await database.db.query.rateLimits.findMany()).toHaveLength(0);
});

test("a signed-in user gets a no-store signature bound to the kind's folder and preset", async () => {
  const { response } = await sign(await sessionHeaders("uploader@example.test"));
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect((await response.json()).params).toMatchObject({
    asset_folder: "prod/event_cover",
    upload_preset: "event_cover",
  });
});

test("card artwork signatures: organizers only while an event has the custom-card option", async () => {
  const email = "owner@example.test";
  const headers = await sessionHeaders(email);
  const artwork = { kind: "card_artwork", type: "image/png", size: 900_000 };
  const [owner] = await database.db.select().from(user).where(eq(user.email, email));
  if (!owner) throw new Error("owner missing");
  const organizer = await createOrganizer(database.db, { ownerUserId: owner.id });
  const event = await createEvent(database.db, { organizerId: organizer.id });
  expect((await sign(headers, artwork)).response.status).toBe(403);
  await database.db.update(events).set({ customCardEnabled: true }).where(eq(events.id, event.id));
  expect((await sign(headers, artwork)).response.status).toBe(200);
});

test("card artwork signatures require an administrator", async () => {
  const email = "designer@example.test";
  const headers = await sessionHeaders(email);
  const artwork = { kind: "card_artwork", type: "image/png", size: 50_000 };
  const refused = await sign(headers, artwork);
  expect(refused.response.status).toBe(403);
  expect(refused.sign).not.toHaveBeenCalled();
  await database.db.update(user).set({ role: "admin" }).where(eq(user.email, email));
  const allowed = await sign(headers, artwork);
  expect(allowed.response.status).toBe(200);
  expect((await allowed.response.json()).params).toMatchObject({
    asset_folder: "prod/card_artwork",
    upload_preset: "card_artwork",
  });
});

test.each([
  [{ kind: "avatar", type: "image/jpeg", size: 1 }, 400, "VALIDATION_FAILED"],
  [{ kind: "event_cover", type: "image/gif", size: 1 }, 415, "FILE_TYPE_NOT_ALLOWED"],
  [
    { kind: "event_cover", type: "image/jpeg", size: MEDIA.maxUploadBytes + 1 },
    413,
    "FILE_TOO_LARGE",
  ],
])("invalid declarations are refused: %j", async (body, status, code) => {
  const { response } = await sign(await sessionHeaders("checks@example.test"), body);
  expect(response.status).toBe(status);
  expect((await response.json()).error.code).toBe(code);
});

test("signatures are rate-limited per user", async () => {
  const headers = await sessionHeaders("busy@example.test");
  for (let i = 0; i < MEDIA.signaturesPerHour; i += 1)
    expect((await sign(headers)).response.status).toBe(200);
  const { response, sign: signer } = await sign(headers);
  expect(response.status).toBe(429);
  expect(response.headers.get("retry-after")).toBe("3600");
  expect(signer).not.toHaveBeenCalled();
  expect((await sign(await sessionHeaders("other@example.test"))).response.status).toBe(200);
});
