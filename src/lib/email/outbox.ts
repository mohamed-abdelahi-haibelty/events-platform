import "server-only";

import { and, asc, eq, gte, inArray, lte, sql } from "drizzle-orm";

import { db, type Database, type Transaction } from "@/db";
import { emailOutbox } from "@/db/schema/email";

import { EMAIL, EMAIL_PRIORITY, type EmailPriority, type Locale, LOCALES } from "../config";
import { serverEnv } from "../env";
import { reportError } from "../errors/report";
import { logger } from "../logger";
import { remainingSends } from "./budget";
import { isRecipientAllowed, type SendResult, type Transport } from "./provider";
import { nextAttempt } from "./retry";
import {
  EMAIL_TEMPLATES,
  isEmailTemplateName,
  renderEmail,
  type EmailPayload,
  type EmailTemplateName,
} from "./templates";
import { defaultTransport } from "./transport";
import { budgetPlan, getSentToday, releaseSend, reserveSend, usageDay } from "./usage";

export type EnqueueOptions = {
  locale: Locale;
  priority: EmailPriority;
  /** One email per event, purpose and person, for example `card:<registrationId>`. */
  dedupeKey: string;
  /** Not before this time (reminders). Defaults to now. */
  sendAfter?: Date;
};

/**
 * Queues an email inside the caller's transaction: if the caller rolls back, no email
 * exists. A second call with the same dedupe key is ignored (`queued: false`).
 * Call `kickOutbox()` after the transaction to send it right after the response.
 */
export async function enqueue<N extends EmailTemplateName>(
  tx: Database | Transaction,
  template: N,
  to: string,
  payload: EmailPayload<N>,
  { locale, priority, dedupeKey, sendAfter }: EnqueueOptions,
): Promise<{ queued: boolean }> {
  const parsed: unknown = EMAIL_TEMPLATES[template].payloadSchema.parse(payload);
  const rows = await tx
    .insert(emailOutbox)
    .values({
      toAddress: to,
      template,
      payload: parsed,
      locale,
      priority: EMAIL_PRIORITY[priority],
      dedupeKey,
      ...(sendAfter ? { sendAfter } : {}),
    })
    .onConflictDoNothing({ target: emailOutbox.dedupeKey })
    .returning({ id: emailOutbox.id });
  return { queued: rows.length === 1 };
}

export type DrainSummary = {
  /** Rows claimed by this drain. */
  processed: number;
  sent: number;
  /** Failed this time, queued again with a later `send_after`. */
  retried: number;
  /** Permanently failed: refused by the provider, invalid, or out of attempts. */
  failed: number;
  suppressed: number;
  /** Claimed but given back untouched because the budget ran out meanwhile. */
  deferred: number;
};

type ClaimedRow = {
  id: string;
  toAddress: string;
  template: string;
  payload: unknown;
  locale: string;
  priority: number;
  attempts: number;
  createdAt: Date;
};

/**
 * Claims up to `count` due rows, highest priority first; with `freshSince`, rows queued
 * since then come before any older row. `FOR UPDATE SKIP LOCKED` lets
 * concurrent drains pick different rows; moving `send_after` past the lease hides the
 * claimed rows from every other drain until they are settled (or the lease expires
 * after a crash, and the provider's idempotency key prevents a second delivery).
 */
async function claimDueRows(
  count: number,
  now: Date,
  freshSince: Date | undefined,
): Promise<ClaimedRow[]> {
  const isFresh = (row: { createdAt: Date }) => !!freshSince && row.createdAt >= freshSince;
  const due = db
    .select({ id: emailOutbox.id })
    .from(emailOutbox)
    .where(and(eq(emailOutbox.status, "queued"), lte(emailOutbox.sendAfter, now)))
    .orderBy(
      ...(freshSince ? [sql`${gte(emailOutbox.createdAt, freshSince)} desc`] : []),
      asc(emailOutbox.priority),
      asc(emailOutbox.sendAfter),
      asc(emailOutbox.id),
    )
    .limit(count)
    .for("update", { skipLocked: true });
  const rows = await db
    .update(emailOutbox)
    .set({
      attempts: sql`${emailOutbox.attempts} + 1`,
      sendAfter: new Date(now.getTime() + EMAIL.claimLeaseSeconds * 1000),
    })
    .where(inArray(emailOutbox.id, due))
    .returning({
      id: emailOutbox.id,
      toAddress: emailOutbox.toAddress,
      template: emailOutbox.template,
      payload: emailOutbox.payload,
      locale: emailOutbox.locale,
      priority: emailOutbox.priority,
      attempts: emailOutbox.attempts,
      createdAt: emailOutbox.createdAt,
    });
  return rows.sort(
    (a, b) =>
      Number(isFresh(b)) - Number(isFresh(a)) ||
      a.priority - b.priority ||
      a.id.localeCompare(b.id),
  );
}

function isLocale(value: string): value is Locale {
  return (LOCALES as readonly string[]).includes(value);
}

async function settle(row: ClaimedRow, result: SendResult, now: Date) {
  if (result.status === "sent") {
    await db
      .update(emailOutbox)
      .set({ status: "sent", sentAt: now, lastError: null })
      .where(eq(emailOutbox.id, row.id));
    return "sent" as const;
  }
  const next = nextAttempt(row.attempts, result.kind, now);
  await db
    .update(emailOutbox)
    .set({
      status: next.status,
      lastError: result.reason,
      ...(next.status === "queued" ? { sendAfter: next.sendAfter } : {}),
    })
    .where(eq(emailOutbox.id, row.id));
  logger.warn("email_send_failed", {
    outboxId: row.id,
    template: row.template,
    attempt: row.attempts,
    reason: result.reason,
    final: next.status === "failed",
  });
  return next.status === "queued" ? ("retried" as const) : ("failed" as const);
}

/** Gives claimed rows back as they were, for a later drain. */
async function unclaim(rows: ClaimedRow[], now: Date) {
  if (rows.length === 0) return;
  await db
    .update(emailOutbox)
    .set({ attempts: sql`${emailOutbox.attempts} - 1`, sendAfter: now })
    .where(
      inArray(
        emailOutbox.id,
        rows.map((row) => row.id),
      ),
    );
}

async function deliver(row: ClaimedRow, transport: Transport): Promise<SendResult> {
  if (!isEmailTemplateName(row.template) || !isLocale(row.locale)) {
    return { status: "failed", kind: "permanent", reason: "unknown_template" };
  }
  let rendered;
  try {
    rendered = await renderEmail(row.template, row.payload, row.locale);
  } catch {
    return { status: "failed", kind: "permanent", reason: "render_failed" };
  }
  try {
    return await transport({
      ...rendered,
      to: row.toAddress,
      template: row.template,
      payload: row.payload,
      idempotencyKey: `outbox-${row.id}`,
    });
  } catch (error) {
    reportError(error, { boundary: "route" });
    return { status: "failed", kind: "retryable", reason: "transport_error" };
  }
}

/**
 * Sends due queued email, highest priority first, within today's budget minus the
 * reserve kept for verification codes. Bounded by `limit`; failures are retried with
 * backoff up to `EMAIL.maxAttempts`. A provider outage leaves rows queued.
 * `freshSince` sends what was queued since then first (the email a person just caused),
 * then the older backlog with the slots left.
 */
export async function drainOutbox({
  limit,
  now = new Date(),
  transport = defaultTransport(),
  freshSince,
}: {
  limit: number;
  now?: Date;
  transport?: Transport;
  freshSince?: Date;
}): Promise<DrainSummary> {
  const summary: DrainSummary = {
    processed: 0,
    sent: 0,
    retried: 0,
    failed: 0,
    suppressed: 0,
    deferred: 0,
  };
  const day = usageDay(now);
  const allowance = Math.min(
    limit,
    remainingSends("queued", { ...budgetPlan(), sentToday: await getSentToday(db, day) }),
  );
  if (allowance <= 0) return summary;

  const rows = await claimDueRows(allowance, now, freshSince);
  summary.processed = rows.length;
  for (const [index, row] of rows.entries()) {
    if (!isRecipientAllowed(serverEnv, row.toAddress)) {
      await db
        .update(emailOutbox)
        .set({ status: "suppressed", lastError: null })
        .where(eq(emailOutbox.id, row.id));
      summary.suppressed += 1;
      continue;
    }
    // Another sender (a code, another drain) may have used the budget meanwhile.
    if (!(await reserveSend(db, "queued", day))) {
      const remaining = rows.slice(index);
      await unclaim(remaining, now);
      summary.deferred += remaining.length;
      break;
    }
    const result = await deliver(row, transport);
    if (result.status === "failed" && result.reason !== "timeout") await releaseSend(db, day);
    summary[await settle(row, result, now)] += 1;
  }
  return summary;
}
