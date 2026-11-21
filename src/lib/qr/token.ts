import type { verifyAsync } from "@noble/ed25519";

/**
 * Signed QR tokens: `v1.<kid>.<payload>.<signature>`, base64url, Ed25519.
 *
 * The payload is binary and holds only the registration id, the event id (16 bytes
 * each) and the registration's nonce: no name, no email. The signature covers
 * `v1.<kid>.<payload>`, so neither the version nor the key id can be swapped.
 *
 * Verification is isomorphic (pages, worker, server): WebCrypto where it supports
 * Ed25519, otherwise the audited `@noble/ed25519` on top of WebCrypto's SHA-512.
 * Signing needs a private key and happens on the server only (`sign.ts`).
 */

export const TOKEN_VERSION = "v1";

export type TokenPayload = { registrationId: string; eventId: string; nonce: string };

export type VerifyResult =
  | { ok: true; kid: string; payload: TokenPayload }
  | { ok: false; reason: "malformed" | "bad_signature" | "unknown_key" };

/** Raw 32-byte Ed25519 public keys by key id. */
export type PublicKeys = Readonly<Record<string, Uint8Array>>;

export type Ed25519Fallback = typeof verifyAsync;

export type SigningKey = { kid: string; privateKey: CryptoKey };

const KID = /^[A-Za-z0-9]{1,16}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ID_BYTES = 16;
const MAX_NONCE_BYTES = 32;
const SIGNATURE_BYTES = 64;
const PUBLIC_KEY_BYTES = 32;
/** Longer than any token this module produces; anything longer is not ours. */
const MAX_TOKEN_LENGTH = 512;

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

export function encodeBase64Url(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i] ?? 0;
    const b = bytes[i + 1] ?? 0;
    const c = bytes[i + 2] ?? 0;
    const triple = (a << 16) | (b << 8) | c;
    const chars = i + 1 >= bytes.length ? 2 : i + 2 >= bytes.length ? 3 : 4;
    for (let k = 0; k < chars; k += 1) out += ALPHABET.charAt((triple >> (18 - 6 * k)) & 63);
  }
  return out;
}

/**
 * Decodes unpadded base64url. Returns null for any other character, an impossible
 * length or set trailing bits, so every byte string has exactly one accepted spelling
 * (otherwise changing the last character could leave a signature valid).
 */
export function decodeBase64Url(text: string): Uint8Array | null {
  if (text.length % 4 === 1) return null;
  const out = new Uint8Array(Math.floor((text.length * 3) / 4));
  let buffer = 0;
  let bits = 0;
  let index = 0;
  for (const char of text) {
    const value = ALPHABET.indexOf(char);
    if (value < 0) return null;
    buffer = (buffer << 6) | value;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out[index] = (buffer >> bits) & 0xff;
      index += 1;
    }
    buffer &= (1 << bits) - 1;
  }
  return buffer === 0 ? out : null;
}

function uuidToBytes(value: string): Uint8Array {
  if (!UUID.test(value)) throw new Error("Token ids must be UUIDs");
  const hex = value.replaceAll("-", "");
  return Uint8Array.from({ length: ID_BYTES }, (_, i) =>
    Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16),
  );
}

function bytesToUuid(bytes: Uint8Array): string {
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function encodePayload(payload: TokenPayload): string {
  const nonce = decodeBase64Url(payload.nonce);
  if (!nonce || nonce.length === 0 || nonce.length > MAX_NONCE_BYTES)
    throw new Error("Token nonce must be 1–32 bytes of base64url");
  const bytes = new Uint8Array(ID_BYTES * 2 + nonce.length);
  bytes.set(uuidToBytes(payload.registrationId), 0);
  bytes.set(uuidToBytes(payload.eventId), ID_BYTES);
  bytes.set(nonce, ID_BYTES * 2);
  return encodeBase64Url(bytes);
}

function decodePayload(bytes: Uint8Array): TokenPayload | null {
  const nonceLength = bytes.length - ID_BYTES * 2;
  if (nonceLength < 1 || nonceLength > MAX_NONCE_BYTES) return null;
  return {
    registrationId: bytesToUuid(bytes.subarray(0, ID_BYTES)),
    eventId: bytesToUuid(bytes.subarray(ID_BYTES, ID_BYTES * 2)),
    nonce: encodeBase64Url(bytes.subarray(ID_BYTES * 2)),
  };
}

/** Signs a registration's token. Deterministic: one registration, one code. */
export async function signToken(payload: TokenPayload, key: SigningKey): Promise<string> {
  if (!KID.test(key.kid)) throw new Error("Token key id must be 1–16 letters or digits");
  const signed = `${TOKEN_VERSION}.${key.kid}.${encodePayload(payload)}`;
  const signature = await crypto.subtle.sign(
    "Ed25519",
    key.privateKey,
    new TextEncoder().encode(signed),
  );
  return `${signed}.${encodeBase64Url(new Uint8Array(signature))}`;
}

async function verifyEd25519(
  publicKey: Uint8Array,
  signature: Uint8Array,
  message: Uint8Array,
  fallback: Ed25519Fallback | undefined,
): Promise<boolean> {
  if (publicKey.length !== PUBLIC_KEY_BYTES) return false;
  let key: CryptoKey;
  try {
    key = await crypto.subtle.importKey(
      "raw",
      new Uint8Array(publicKey),
      { name: "Ed25519" },
      false,
      ["verify"],
    );
  } catch {
    // Browsers without Ed25519 in WebCrypto (Chrome < 137, Safari < 17, Firefox < 129).
    const verify = fallback ?? (await import("@noble/ed25519")).verifyAsync;
    return verify(signature, message, publicKey).catch(() => false);
  }
  return crypto.subtle
    .verify("Ed25519", key, new Uint8Array(signature), new Uint8Array(message))
    .catch(() => false);
}

/** Load the fallback before leaving the network on browsers without native Ed25519. */
export async function warmTokenVerifier(encodedKeys: string) {
  const [key] = Object.values(parsePublicKeys(encodedKeys));
  if (!key) return;
  try {
    await crypto.subtle.importKey("raw", new Uint8Array(key), "Ed25519", false, ["verify"]);
  } catch {
    await import("@noble/ed25519");
  }
}

/** Checks a scanned token. Never throws: any unexpected input is `malformed`. */
export async function verifyToken(
  token: unknown,
  publicKeys: PublicKeys,
  fallback?: Ed25519Fallback,
): Promise<VerifyResult> {
  if (typeof token !== "string" || token.length > MAX_TOKEN_LENGTH)
    return { ok: false, reason: "malformed" };
  const parts = token.split(".");
  if (parts.length !== 4) return { ok: false, reason: "malformed" };
  const [version = "", kid = "", payloadText = "", signatureText = ""] = parts;
  if (version !== TOKEN_VERSION || !KID.test(kid)) return { ok: false, reason: "malformed" };
  const payloadBytes = decodeBase64Url(payloadText);
  const signature = decodeBase64Url(signatureText);
  const payload = payloadBytes ? decodePayload(payloadBytes) : null;
  if (!payload || signature?.length !== SIGNATURE_BYTES) return { ok: false, reason: "malformed" };
  const publicKey = Object.hasOwn(publicKeys, kid) ? publicKeys[kid] : undefined;
  if (!publicKey) return { ok: false, reason: "unknown_key" };
  const message = new TextEncoder().encode(`${version}.${kid}.${payloadText}`);
  return (await verifyEd25519(publicKey, signature, message, fallback))
    ? { ok: true, kid, payload }
    : { ok: false, reason: "bad_signature" };
}

/**
 * Reads `NEXT_PUBLIC_QR_PUBLIC_KEYS`: `kid:base64url,kid:base64url` (the current key
 * first, older keys kept during a rotation). Entries that are not a valid key id and
 * a 32-byte key are skipped.
 */
export function parsePublicKeys(value: string | undefined): PublicKeys {
  const keys: Record<string, Uint8Array> = {};
  for (const entry of (value ?? "").split(",")) {
    const [kid = "", key = "", ...rest] = entry.trim().split(":");
    const bytes = decodeBase64Url(key);
    if (rest.length === 0 && KID.test(kid) && bytes?.length === PUBLIC_KEY_BYTES) keys[kid] = bytes;
  }
  return keys;
}
