import "server-only";

import { and, count, eq, inArray, lt, min, ne } from "drizzle-orm";

import { db } from "@/db";
import { emailDailyUsage, emailLinkUses, emailOutbox } from "@/db/schema/email";
import { hasTestMailbox, testMailbox } from "@/db/test-support/test-mailbox";

import { EMAIL } from "../config";
import { serverEnv } from "../env";
import { getSentToday, usageDay } from "./usage";

const DAY_MS = 24 * 60 * 60 * 1000;

export type EmailPurgeSummary = {
  outbox: number;
  usage: number;
  testMailbox: number;
  linkUses: number;
};

/**
 * Deletes finished outbox rows (sent, failed, suppressed) and usage days older than the
 * retention period, records of used email links past their expiry, and old captured
 * test email. Each delete is bounded.
 */
export async function purgeEmail(now: Date = new Date()): Promise<EmailPurgeSummary> {
  const cutoff = new Date(now.getTime() - EMAIL.retentionDays * DAY_MS);
  const expiredOutbox = db
    .select({ id: emailOutbox.id })
    .from(emailOutbox)
    .where(and(ne(emailOutbox.status, "queued"), lt(emailOutbox.updatedAt, cutoff)))
    .limit(EMAIL.purgeBatchSize);
  const outbox = await db
    .delete(emailOutbox)
    .where(inArray(emailOutbox.id, expiredOutbox))
    .returning({ id: emailOutbox.id });
  const usage = await db
    .delete(emailDailyUsage)
    .where(lt(emailDailyUsage.day, usageDay(cutoff)))
    .returning({ day: emailDailyUsage.day });
  const expiredLinks = db
    .select({ nonce: emailLinkUses.nonce })
    .from(emailLinkUses)
    .where(lt(emailLinkUses.expiresAt, now))
    .limit(EMAIL.purgeBatchSize);
  const linkUses = await db
    .delete(emailLinkUses)
    .where(inArray(emailLinkUses.nonce, expiredLinks))
    .returning({ nonce: emailLinkUses.nonce });

  let testMailboxCount = 0;
  if (hasTestMailbox(serverEnv.APP_ENV)) {
    const testCutoff = new Date(now.getTime() - EMAIL.testMailboxRetentionDays * DAY_MS);
    const expiredTestMail = db
      .select({ id: testMailbox.id })
      .from(testMailbox)
      .where(lt(testMailbox.createdAt, testCutoff))
      .limit(EMAIL.purgeBatchSize);
    const deleted = await db
      .delete(testMailbox)
      .where(inArray(testMailbox.id, expiredTestMail))
      .returning({ id: testMailbox.id });
    testMailboxCount = deleted.length;
  }
  return {
    outbox: outbox.length,
    usage: usage.length,
    testMailbox: testMailboxCount,
    linkUses: linkUses.length,
  };
}

export type EmailStats = {
  sentToday: number;
  queued: number;
  /** Age of the oldest email still waiting, in seconds; `null` when the queue is empty. */
  oldestQueuedAgeSeconds: number | null;
};

/** The numbers shown on the administrators' dashboard. */
export async function getEmailStats(now: Date = new Date()): Promise<EmailStats> {
  const [[queue], sentToday] = await Promise.all([
    db
      .select({ queued: count(), oldest: min(emailOutbox.createdAt) })
      .from(emailOutbox)
      .where(eq(emailOutbox.status, "queued")),
    getSentToday(db, usageDay(now)),
  ]);
  const oldest = queue?.oldest ?? null;
  return {
    sentToday,
    queued: queue?.queued ?? 0,
    oldestQueuedAgeSeconds:
      oldest === null ? null : Math.max(0, Math.floor((now.getTime() - oldest.getTime()) / 1000)),
  };
}
