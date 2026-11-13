import { createHash, timingSafeEqual } from "node:crypto";

import { z } from "zod";

const bearerSchema = z.string().regex(/^Bearer \S+$/);

const digest = (value: string) => createHash("sha256").update(value).digest();

/**
 * Vercel Cron calls with `Authorization: Bearer <CRON_SECRET>`. Without a configured
 * secret every request is refused. Compared in constant time.
 */
export function isCronAuthorized(authorization: string | null, secret: string | undefined) {
  const header = bearerSchema.safeParse(authorization);
  if (!secret || !header.success) return false;
  return timingSafeEqual(digest(header.data), digest(`Bearer ${secret}`));
}
