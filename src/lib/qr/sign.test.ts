import { beforeEach, expect, test, vi } from "vitest";

import { encodeBase64Url, verifyToken } from "./token";

vi.mock("server-only", () => ({}));

const env: { QR_SIGNING_PRIVATE_KEY?: string; QR_SIGNING_KEY_ID?: string } = {};
vi.mock("../env", () => ({ serverEnv: env }));

const PAYLOAD = {
  registrationId: "0195f3a2-7c1e-7d40-9a8b-1c2d3e4f5a6b",
  eventId: "0195f3a2-0000-7abc-8def-0123456789ab",
  nonce: "q1w2e3r4t5y6u7i8",
};

beforeEach(() => {
  vi.resetModules();
  delete env.QR_SIGNING_PRIVATE_KEY;
  delete env.QR_SIGNING_KEY_ID;
});

test("signs with the configured key; the public key verifies it", async () => {
  const pair = (await crypto.subtle.generateKey({ name: "Ed25519" }, true, [
    "sign",
    "verify",
  ])) as CryptoKeyPair;
  env.QR_SIGNING_PRIVATE_KEY = encodeBase64Url(
    new Uint8Array(await crypto.subtle.exportKey("pkcs8", pair.privateKey)),
  );
  env.QR_SIGNING_KEY_ID = "t1";
  const publicKey = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
  const { signRegistrationToken } = await import("./sign");
  const token = await signRegistrationToken(PAYLOAD);
  expect(await verifyToken(token, { t1: publicKey })).toMatchObject({ ok: true, kid: "t1" });
});

test("fails loudly without a key, and retries once one is set", async () => {
  const { signRegistrationToken } = await import("./sign");
  await expect(signRegistrationToken(PAYLOAD)).rejects.toThrow(/not configured/);
  const pair = (await crypto.subtle.generateKey({ name: "Ed25519" }, true, [
    "sign",
    "verify",
  ])) as CryptoKeyPair;
  env.QR_SIGNING_PRIVATE_KEY = encodeBase64Url(
    new Uint8Array(await crypto.subtle.exportKey("pkcs8", pair.privateKey)),
  );
  env.QR_SIGNING_KEY_ID = "t2";
  await expect(signRegistrationToken(PAYLOAD)).resolves.toMatch(/^v1\.t2\./);
});
