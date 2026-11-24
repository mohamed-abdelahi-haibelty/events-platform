import "server-only";

import { and, asc, eq, isNull, or } from "drizzle-orm";

import type { Database } from "@/db";
import { user } from "@/db/schema/auth";

import { backupHealth, readBackupState } from "../backup/status";
import { ADMIN, DEFAULT_LOCALE } from "../config";
import { enqueue } from "../email/outbox";
import { collectUsage } from "./providers";
import { assessUsage, isoWeekKey, isUsageReportDay } from "./thresholds";

/**
 * The weekly provider usage report (Monday daily run): one email per active
 * administrator per ISO week, with every service against its free limit and those at
 * 70% or more first. A second run in the same week queues nothing.
 */
export async function sendUsageReport(db: Database, now: Date) {
  if (!isUsageReportDay(now)) return { skipped: 1 };
  const week = isoWeekKey(now);
  const [collected, backupState] = await Promise.all([collectUsage(db, now), readBackupState(db)]);
  const backup = backupHealth(backupState, now);
  const rows = assessUsage(collected).map((row) => ({
    ...row,
    used: row.used === null ? null : Math.round(row.used * 100) / 100,
  }));
  const admins = await db
    .select({ id: user.id, email: user.email, locale: user.locale })
    .from(user)
    .where(and(eq(user.role, "admin"), or(isNull(user.banned), eq(user.banned, false))))
    .orderBy(asc(user.id))
    .limit(ADMIN.summaryMaxRecipients);
  let queued = 0;
  for (const admin of admins) {
    const result = await enqueue(
      db,
      "usage-report",
      admin.email,
      { week, rows, backup },
      {
        locale: admin.locale ?? DEFAULT_LOCALE,
        priority: "notice",
        dedupeKey: `usage-report:${admin.id}:${week}`,
        sendAfter: now,
      },
    );
    if (result.queued) queued += 1;
  }
  return {
    queued,
    warnings: rows.filter((row) => row.status === "warning").length,
    unavailable: rows.filter((row) => row.status === "unavailable").length,
  };
}
