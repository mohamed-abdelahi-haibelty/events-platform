import "server-only";

import { serverEnv } from "../env";
import { decodeBase64Url, type SigningKey, signToken, type TokenPayload } from "./token";

let cached: Promise<SigningKey> | null = null;

async function importSigningKey(): Promise<SigningKey> {
  const { QR_SIGNING_PRIVATE_KEY, QR_SIGNING_KEY_ID } = serverEnv;
  const pkcs8 = QR_SIGNING_PRIVATE_KEY ? decodeBase64Url(QR_SIGNING_PRIVATE_KEY) : null;
  if (!pkcs8 || !QR_SIGNING_KEY_ID)
    throw new Error("QR signing is not configured (QR_SIGNING_PRIVATE_KEY, QR_SIGNING_KEY_ID)");
  const privateKey = await crypto.subtle.importKey(
    "pkcs8",
    new Uint8Array(pkcs8),
    { name: "Ed25519" },
    false,
    ["sign"],
  );
  return { kid: QR_SIGNING_KEY_ID, privateKey };
}

/** The platform key, imported once per instance. */
function signingKey(): Promise<SigningKey> {
  cached ??= importSigningKey().catch((error: unknown) => {
    cached = null;
    throw error;
  });
  return cached;
}

/** The signed QR token of a registration (its ids and nonce, nothing personal). */
export async function signRegistrationToken(payload: TokenPayload): Promise<string> {
  return signToken(payload, await signingKey());
}
