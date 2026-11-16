import { describe, expect, test } from "vitest";

import { generateCardToken, generateQrNonce } from "./card-token";

const URL_SAFE = /^[A-Za-z0-9_-]+$/;

describe("registration tokens", () => {
  test("a card token carries 128 random bits, URL-safe and unpadded", () => {
    const token = generateCardToken();
    expect(token).toMatch(URL_SAFE);
    expect(Buffer.from(token, "base64url")).toHaveLength(16);
  });

  test("a QR nonce is URL-safe and short", () => {
    const nonce = generateQrNonce();
    expect(nonce).toMatch(URL_SAFE);
    expect(Buffer.from(nonce, "base64url")).toHaveLength(12);
  });

  test("tokens are never repeated", () => {
    const tokens = new Set(Array.from({ length: 1000 }, generateCardToken));
    const nonces = new Set(Array.from({ length: 1000 }, generateQrNonce));
    expect(tokens.size).toBe(1000);
    expect(nonces.size).toBe(1000);
  });
});
