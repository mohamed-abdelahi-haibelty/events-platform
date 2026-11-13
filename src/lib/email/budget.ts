/**
 * Daily sending budget. Pure rules: the counter itself lives in `email_daily_usage`
 * and is only ever raised by a conditional update up to `budgetCap`.
 */

/** A verification code (sent immediately) or any other email (queued). */
export type SendKind = "code" | "queued";

export type BudgetPlan = { dailyLimit: number; codeReserve: number };
export type BudgetUsage = BudgetPlan & { sentToday: number };

/** The highest value today's counter may reach for a send of this kind. */
export function budgetCap(kind: SendKind, { dailyLimit, codeReserve }: BudgetPlan): number {
  return kind === "code" ? dailyLimit : Math.max(0, dailyLimit - codeReserve);
}

/** How many more emails of this kind may be sent today. */
export function remainingSends(kind: SendKind, usage: BudgetUsage): number {
  return Math.max(0, budgetCap(kind, usage) - usage.sentToday);
}
