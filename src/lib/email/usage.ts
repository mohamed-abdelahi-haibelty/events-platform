import "server-only";

import { eq, sql } from "drizzle-orm";

import type { Database, Transaction } from "@/db";
import { emailDailyUsage } from "@/db/schema/email";

type Executor = Database | Transaction;

/** The provider's quota day: the UTC date. */
export function usageDay(now: Date): string {
  return now.toISOString().slice(0, 10);
}

export async function getSentToday(db: Executor, day: string): Promise<number> {
  const [row] = await db
    .select({ sentCount: emailDailyUsage.sentCount })
    .from(emailDailyUsage)
    .where(eq(emailDailyUsage.day, day))
    .limit(1);
  return row?.sentCount ?? 0;
}

/** Counts one send for the day (dashboard and usage report). There is no daily cap. */
export async function countSend(db: Executor, day: string): Promise<void> {
  await db
    .insert(emailDailyUsage)
    .values({ day, sentCount: 1 })
    .onConflictDoUpdate({
      target: emailDailyUsage.day,
      set: { sentCount: sql`${emailDailyUsage.sentCount} + 1`, updatedAt: new Date() },
    });
}

/** Takes back a counted send the provider certainly did not accept. */
export async function uncountSend(db: Executor, day: string): Promise<void> {
  await db
    .update(emailDailyUsage)
    .set({ sentCount: sql`greatest(${emailDailyUsage.sentCount} - 1, 0)` })
    .where(eq(emailDailyUsage.day, day));
}
