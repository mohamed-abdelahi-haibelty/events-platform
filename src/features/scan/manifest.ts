import "server-only";

import { and, asc, eq, gt, sql } from "drizzle-orm";

import type { Transaction } from "@/db";
import { checkIns } from "@/db/schema/checkins";
import { registrations } from "@/db/schema/registrations";
import { listCheckInDays } from "@/features/checkin/service";
import type { Identity } from "@/lib/authz/session";
import { SCAN_SYNC } from "@/lib/config";
import { AppError } from "@/lib/errors/app-error";

import { lockScanEvent } from "./lib/check-in-access";
import type { ManifestPage, ManifestUse } from "@/lib/pwa/scanner-types";

export async function readManifestPage(
  tx: Transaction,
  eventId: string,
  actor: Identity & { scanAgent: boolean },
  query: { cursor?: string | undefined; after?: string | undefined },
  publicKeys: string,
  syncing = false,
): Promise<ManifestPage> {
  // Existing registration and attendance writers hold a conflicting event lock. Read
  // the database clock under that same lock so a delta cannot skip an in-flight write.
  const event = await lockScanEvent(
    tx,
    eventId,
    actor.scanAgent ? actor.userId : null,
    "no key update",
  );
  const expiresAt = event.endsAt.getTime() + SCAN_SYNC.manifestRetentionMs;
  const expired = expiresAt <= Date.now();
  if (expired && !syncing) throw new AppError("EVENT_CANCELLED");

  const [clock] = await tx
    .execute<{ cursor: string }>(
      sql`select to_char(clock_timestamp() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as cursor`,
    )
    .then((result) => result.rows);
  if (!clock) throw new Error("Scanner manifest cursor unavailable");
  const days = await listCheckInDays(tx, eventId);
  const rows = expired
    ? []
    : await tx
        .select({
          id: registrations.id,
          nonce: registrations.qrNonce,
          status: registrations.status,
          name: sql<string>`concat_ws(' ', nullif(${registrations.sharedProfile}->>'first_name', ''),
        nullif(${registrations.sharedProfile}->>'last_name', ''))`,
          used: sql<ManifestUse[]>`coalesce((select jsonb_agg(jsonb_build_object(
        'dayId', ${checkIns.eventDayId}, 'at', ${checkIns.checkedInAt}, 'method', ${checkIns.method}
      ) order by ${checkIns.eventDayId}) from ${checkIns}
      where ${checkIns.registrationId} = registrations.id and ${checkIns.removedAt} is null),
      '[]'::jsonb)`,
        })
        .from(registrations)
        .where(
          and(
            eq(registrations.eventId, eventId),
            query.after ? gt(registrations.id, query.after) : undefined,
            query.cursor
              ? sql`(${registrations.updatedAt} >= ${query.cursor}::timestamptz or exists (
            select 1 from ${checkIns} where ${checkIns.registrationId} = ${registrations.id}
            and ${checkIns.scanUpdatedAt} >= ${query.cursor}::timestamptz))`
              : undefined,
          ),
        )
        .orderBy(asc(registrations.id))
        .limit(SCAN_SYNC.manifestPageSize + 1);
  const page = rows.slice(0, SCAN_SYNC.manifestPageSize);
  return {
    eventId,
    accountId: actor.userId,
    canDiscard: !actor.scanAgent,
    timeZone: event.timeZone,
    expiresAt,
    publicKeys,
    days: days.map((day) => ({
      ...day,
      startsAt: day.startsAt.toISOString(),
      endsAt: day.endsAt.toISOString(),
    })),
    cursor: clock.cursor,
    next: rows.length > page.length ? (page.at(-1)?.id ?? null) : null,
    registrations: page,
  };
}
