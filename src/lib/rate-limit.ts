import { createHmac } from "node:crypto";
import { sql } from "drizzle-orm";
import { z } from "zod";
import type { Database, Transaction } from "@/db";
import { rateLimits } from "@/db/schema/rate-limits";

/** HMAC prevents dictionary recovery of email/IP keys from stored counters. */
export function rateLimitKey(scope: string, value: string, secret: string) {
  return `${scope}:${createHmac("sha256", secret).update(value).digest("hex")}`;
}

/** Fixed UTC windows. A conditional upsert grants a slot atomically across instances. */
export async function consumeRateLimit(
  db: Database | Transaction,
  key: string,
  limit: number,
  windowSeconds: number,
  now = new Date(),
) {
  z.string().min(1).max(200).parse(key);
  z.number().int().positive().max(86400).parse(windowSeconds);
  z.number().int().positive().parse(limit);
  const windowMs = windowSeconds * 1000;
  const start = new Date(Math.floor(now.getTime() / windowMs) * windowMs);
  const rows = await db
    .insert(rateLimits)
    .values({ key, windowStart: start, count: 1 })
    .onConflictDoUpdate({
      target: rateLimits.key,
      set: {
        count: sql`case when ${rateLimits.windowStart} < ${start} then 1 else ${rateLimits.count} + 1 end`,
        windowStart: start,
        updatedAt: now,
      },
      setWhere: sql`${rateLimits.windowStart} < ${start} or ${rateLimits.count} < ${limit}`,
    })
    .returning({ count: rateLimits.count });
  return {
    allowed: rows.length === 1,
    retryAfter: Math.ceil((start.getTime() + windowMs - now.getTime()) / 1000),
  };
}
