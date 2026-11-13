import "server-only";
import { inArray, lt } from "drizzle-orm";
import { db } from "@/db";
import { rateLimit, verification } from "@/db/schema/auth";
import { rateLimits } from "@/db/schema/rate-limits";
import { AUTH } from "@/lib/config";

/** Bounded cleanup of expired security records; no new cron or polling loop. */
export async function purgeAuth(now = new Date()) {
  const cutoff = new Date(now.getTime() - AUTH.retentionSeconds * 1000);
  const codes = await db
    .delete(verification)
    .where(
      inArray(
        verification.id,
        db
          .select({ id: verification.id })
          .from(verification)
          .where(lt(verification.expiresAt, cutoff))
          .orderBy(verification.expiresAt)
          .limit(AUTH.purgeBatchSize),
      ),
    )
    .returning({ id: verification.id });
  const limits = await db
    .delete(rateLimits)
    .where(
      inArray(
        rateLimits.key,
        db
          .select({ key: rateLimits.key })
          .from(rateLimits)
          .where(lt(rateLimits.windowStart, cutoff))
          .orderBy(rateLimits.windowStart)
          .limit(AUTH.purgeBatchSize),
      ),
    )
    .returning({ key: rateLimits.key });
  const libraryLimits = await db
    .delete(rateLimit)
    .where(
      inArray(
        rateLimit.id,
        db
          .select({ id: rateLimit.id })
          .from(rateLimit)
          .where(lt(rateLimit.lastRequest, cutoff.getTime()))
          .orderBy(rateLimit.lastRequest)
          .limit(AUTH.purgeBatchSize),
      ),
    )
    .returning({ id: rateLimit.id });
  return { codes: codes.length, limits: limits.length, libraryLimits: libraryLimits.length };
}
