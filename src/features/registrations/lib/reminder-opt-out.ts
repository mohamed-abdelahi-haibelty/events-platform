import { createHmac, timingSafeEqual } from "node:crypto";

import { z } from "zod";

import { LOCALES, type Locale } from "@/lib/config";

/**
 * The "turn off reminders" link in a reminder email: no login, so the link itself names
 * the user and is signed (HMAC-SHA256 with a purpose label). The nonce makes each link
 * usable once (the server records it); the expiry bounds how long that record is kept.
 */
export type OptOutLink = { userId: string; locale: Locale; nonce: string; expiresAt: Date };

const PURPOSE = "reminders-off.v1.";

const payloadSchema = z.strictObject({
  u: z.string().min(1).max(100),
  l: z.enum(LOCALES),
  n: z.string().min(16).max(64),
  e: z.number().int().positive(),
});

function sign(body: string, secret: string): Buffer {
  return createHmac("sha256", secret)
    .update(PURPOSE + body)
    .digest();
}

export function signOptOutToken(link: OptOutLink, secret: string): string {
  const body = Buffer.from(
    JSON.stringify({
      u: link.userId,
      l: link.locale,
      n: link.nonce,
      e: Math.floor(link.expiresAt.getTime() / 1000),
    }),
  ).toString("base64url");
  return `${body}.${sign(body, secret).toString("base64url")}`;
}

/** The link's content when the signature is valid and it has not expired; else null. */
export function verifyOptOutToken(token: string, secret: string, now: Date): OptOutLink | null {
  const parts = token.split(".");
  if (parts.length !== 2 || token.length > 400) return null;
  const [body = "", signature = ""] = parts;
  const expected = sign(body, secret);
  const given = Buffer.from(signature, "base64url");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  let parsed;
  try {
    parsed = payloadSchema.safeParse(JSON.parse(Buffer.from(body, "base64url").toString("utf8")));
  } catch {
    return null;
  }
  if (!parsed.success || parsed.data.e * 1000 < now.getTime()) return null;
  return {
    userId: parsed.data.u,
    locale: parsed.data.l,
    nonce: parsed.data.n,
    expiresAt: new Date(parsed.data.e * 1000),
  };
}
