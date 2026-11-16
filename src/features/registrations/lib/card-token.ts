import { randomBytes } from "node:crypto";

/**
 * The secret of a registration's card link: 128 random bits, URL-safe. Unguessable,
 * so the link alone opens the card; it stops working once the registration is cancelled.
 */
export function generateCardToken(): string {
  return randomBytes(16).toString("base64url");
}

/** The nonce signed into the registration's QR code (96 random bits, URL-safe). */
export function generateQrNonce(): string {
  return randomBytes(12).toString("base64url");
}
