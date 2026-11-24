import { afterEach, describe, expect, test, vi } from "vitest";

import {
  decodeBase64Url,
  encodeBase64Url,
  parsePublicKeys,
  signToken,
  type TokenPayload,
  verifyToken,
} from "./token";

const PAYLOAD: TokenPayload = {
  registrationId: "0195f3a2-7c1e-7d40-9a8b-1c2d3e4f5a6b",
  eventId: "0195f3a2-0000-7abc-8def-0123456789ab",
  nonce: "q1w2e3r4t5y6u7i8",
};

async function keyPair() {
  const pair = (await crypto.subtle.generateKey({ name: "Ed25519" }, true, [
    "sign",
    "verify",
  ])) as CryptoKeyPair;
  const raw = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
  return { privateKey: pair.privateKey, publicKey: raw };
}

afterEach(() => vi.restoreAllMocks());

describe("signToken / verifyToken", () => {
  test("round-trips the payload under its key id", async () => {
    const { privateKey, publicKey } = await keyPair();
    const token = await signToken(PAYLOAD, { kid: "k1", privateKey });
    expect(token).toMatch(/^v1\.k1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/);
    expect(await verifyToken(token, { k1: publicKey })).toEqual({
      ok: true,
      kid: "k1",
      payload: PAYLOAD,
    });
  });

  test("is deterministic: the same registration always shows the same code", async () => {
    const { privateKey } = await keyPair();
    const key = { kid: "k1", privateKey };
    expect(await signToken(PAYLOAD, key)).toBe(await signToken(PAYLOAD, key));
  });

  test("any single-character change fails verification", async () => {
    const { privateKey, publicKey } = await keyPair();
    const token = await signToken(PAYLOAD, { kid: "k1", privateKey });
    const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_.";
    for (let index = 0; index < token.length; index += 1) {
      const current = token.charAt(index);
      const replacement = alphabet.charAt((alphabet.indexOf(current) + 1) % alphabet.length);
      const changed = token.slice(0, index) + replacement + token.slice(index + 1);
      const result = await verifyToken(changed, { k1: publicKey });
      expect(result.ok, `position ${index}`).toBe(false);
    }
  });

  test("a token signed with another key fails", async () => {
    const signer = await keyPair();
    const other = await keyPair();
    const token = await signToken(PAYLOAD, { kid: "k1", privateKey: signer.privateKey });
    expect(await verifyToken(token, { k1: other.publicKey })).toEqual({
      ok: false,
      reason: "bad_signature",
    });
  });

  test("an unknown key id is reported as such", async () => {
    const { privateKey, publicKey } = await keyPair();
    const token = await signToken(PAYLOAD, { kid: "k2", privateKey });
    expect(await verifyToken(token, { k1: publicKey })).toEqual({
      ok: false,
      reason: "unknown_key",
    });
  });

  test("the key id is signed: relabelling a token with another known key fails", async () => {
    const { privateKey, publicKey } = await keyPair();
    const token = await signToken(PAYLOAD, { kid: "k1", privateKey });
    const relabelled = token.replace(/^v1\.k1\./, "v1.k2.");
    expect(await verifyToken(relabelled, { k1: publicKey, k2: publicKey })).toEqual({
      ok: false,
      reason: "bad_signature",
    });
  });

  test("malformed input never throws", async () => {
    const { publicKey } = await keyPair();
    const keys = { k1: publicKey };
    const inputs: unknown[] = [
      "",
      "v1",
      "v1.k1",
      "v1.k1.abc",
      "v2.k1.abc.def",
      "v1..abc.def",
      "v1.k1.abc.def.ghi",
      "v1.k1.!!!.def",
      "v1.k1.AAAA.AAAA",
      `v1.k1.${"A".repeat(5000)}.AAAA`,
      "https://example.com",
      null,
      undefined,
      42,
      { token: "v1" },
    ];
    for (const input of inputs)
      expect(await verifyToken(input, keys), String(input)).toEqual({
        ok: false,
        reason: "malformed",
      });
  });

  test("a wrong-length public key is a bad signature, not a crash", async () => {
    const { privateKey } = await keyPair();
    const token = await signToken(PAYLOAD, { kid: "k1", privateKey });
    expect(await verifyToken(token, { k1: new Uint8Array(5) })).toEqual({
      ok: false,
      reason: "bad_signature",
    });
  });

  test("devices without Ed25519 in WebCrypto verify with the fallback library", async () => {
    const { privateKey, publicKey } = await keyPair();
    const token = await signToken(PAYLOAD, { kid: "k1", privateKey });
    const tampered = `${token.slice(0, -2)}${token.endsWith("AA") ? "BA" : "AA"}`;
    const importKey = vi
      .spyOn(crypto.subtle, "importKey")
      .mockRejectedValue(new DOMException("Unsupported", "NotSupportedError"));
    expect((await verifyToken(token, { k1: publicKey })).ok).toBe(true);
    expect((await verifyToken(tampered, { k1: publicKey })).ok).toBe(false);
    expect(importKey).toHaveBeenCalled();
  });
});

describe("payload", () => {
  test("carries the two ids and the nonce only, no personal data", async () => {
    const { privateKey } = await keyPair();
    const token = await signToken(PAYLOAD, { kid: "k1", privateKey });
    const [, , payload = ""] = token.split(".");
    const bytes = decodeBase64Url(payload);
    // 16-byte registration id, 16-byte event id, then the nonce: nothing else.
    expect(bytes).not.toBeNull();
    expect(bytes?.length).toBe(16 + 16 + 12);
    const text = new TextDecoder("utf-8", { fatal: false }).decode(bytes ?? new Uint8Array());
    expect(text).not.toMatch(/[a-z]{4,}/i);
  });

  test("refuses ids that are not UUIDs and nonces outside 1–32 bytes", async () => {
    const { privateKey } = await keyPair();
    const key = { kid: "k1", privateKey };
    await expect(signToken({ ...PAYLOAD, eventId: "event-1" }, key)).rejects.toThrow();
    await expect(signToken({ ...PAYLOAD, nonce: "" }, key)).rejects.toThrow();
    await expect(signToken({ ...PAYLOAD, nonce: "A".repeat(50) }, key)).rejects.toThrow();
    await expect(signToken(PAYLOAD, { kid: "bad kid", privateKey })).rejects.toThrow();
  });
});

describe("base64url", () => {
  test("round-trips and refuses non-canonical text", () => {
    const bytes = new Uint8Array([0, 1, 2, 250, 251, 252, 253, 254, 255]);
    const text = encodeBase64Url(bytes);
    expect(text).not.toMatch(/[+/=]/);
    expect(decodeBase64Url(text)).toEqual(bytes);
    expect(decodeBase64Url("AB")).toBeNull(); // trailing bits set: two spellings of one byte
    expect(decodeBase64Url("A")).toBeNull();
    expect(decodeBase64Url("AA==")).toBeNull();
    expect(decodeBase64Url("")).toEqual(new Uint8Array());
  });
});

describe("parsePublicKeys", () => {
  test("reads `kid:key` pairs separated by commas", async () => {
    const one = await keyPair();
    const two = await keyPair();
    const keys = parsePublicKeys(
      ` k1:${encodeBase64Url(one.publicKey)} , k2:${encodeBase64Url(two.publicKey)}`,
    );
    expect(Object.keys(keys)).toEqual(["k1", "k2"]);
    expect(keys.k1).toEqual(one.publicKey);
  });

  test("skips entries that are not a key id and a 32-byte key", () => {
    expect(parsePublicKeys(undefined)).toEqual({});
    expect(parsePublicKeys("k1:AAAA,nocolon,bad kid:AAAA")).toEqual({});
  });
});

test("a key rotation accepts both active ids and rejects the retired id", async () => {
  const old = await keyPair();
  const next = await keyPair();
  const oldToken = await signToken(PAYLOAD, { kid: "old", privateKey: old.privateKey });
  const nextToken = await signToken(PAYLOAD, { kid: "next", privateKey: next.privateKey });
  const overlap = { next: next.publicKey, old: old.publicKey };
  expect(await verifyToken(oldToken, overlap)).toMatchObject({ ok: true, payload: PAYLOAD });
  expect(await verifyToken(nextToken, overlap)).toMatchObject({ ok: true, payload: PAYLOAD });
  expect(await verifyToken(nextToken, { next: next.publicKey })).toMatchObject({ ok: true });
  expect(await verifyToken(oldToken, { next: next.publicKey })).toMatchObject({ ok: false });
});
