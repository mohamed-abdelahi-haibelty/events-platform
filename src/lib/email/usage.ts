import "server-only";

import { eq, sql } from "drizzle-orm";

import type { Database, Transaction } from "@/db";
import { emailDailyUsage } from "@/db/schema/email";

import { EMAIL } from "../config";
import { serverEnv } from "../env";
import { budgetCap, remainingSends, type BudgetPlan, type SendKind } from "./budget";

type Executor = Database | Transaction;

export function budgetPlan(): BudgetPlan {
  return {
    dailyLimit: serverEnv.EMAIL_DAILY_LIMIT ?? EMAIL.defaultDailyLimit,
    codeReserve: EMAIL.codeReserve,
  };
}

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

/**
 * Whether a queued email (a card) waits for a later day: today's budget for queued
 * email is spent. The account shows the card meanwhile.
 */
export async function isQueuedEmailDelayed(db: Executor, now = new Date()): Promise<boolean> {
  const sentToday = await getSentToday(db, usageDay(now));
  return remainingSends("queued", { ...budgetPlan(), sentToday }) === 0;
}

/**
 * Counts one send against today's budget, only if the counter stays within the cap for
 * this kind of email. One conditional statement: correct under any concurrency.
 */
export async function reserveSend(db: Executor, kind: SendKind, day: string): Promise<boolean> {
  const cap = budgetCap(kind, budgetPlan());
  if (cap <= 0) return false;
  const rows = await db
    .insert(emailDailyUsage)
    .values({ day, sentCount: 1 })
    .onConflictDoUpdate({
      target: emailDailyUsage.day,
      set: { sentCount: sql`${emailDailyUsage.sentCount} + 1`, updatedAt: new Date() },
      setWhere: sql`${emailDailyUsage.sentCount} < ${cap}`,
    })
    .returning({ sentCount: emailDailyUsage.sentCount });
  return rows.length === 1;
}

/** Gives back a reserved send the provider certainly did not accept. */
export async function releaseSend(db: Executor, day: string): Promise<void> {
  await db
    .update(emailDailyUsage)
    .set({ sentCount: sql`greatest(${emailDailyUsage.sentCount} - 1, 0)` })
    .where(eq(emailDailyUsage.day, day));
}
