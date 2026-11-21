import "server-only";

import { addBreadcrumb } from "@sentry/nextjs";
import { and, eq, isNull } from "drizzle-orm";

import type { Database, Transaction } from "@/db";
import { checkInDuplicates, checkIns } from "@/db/schema/checkins";
import { registrations } from "@/db/schema/registrations";
import { chooseCheckInDay, type CheckInDay } from "@/features/checkin/lib/current-day";
import { decideCheckIn, DECISION_CODES } from "@/features/checkin/lib/decide";
import { listCheckInDays } from "@/features/checkin/service";
import { writeAudit } from "@/lib/audit";
import type { Identity } from "@/lib/authz/session";
import { reportError } from "@/lib/errors/report";
import { SCAN_SYNC_CATEGORY } from "@/lib/observability/scan-breadcrumb";
import type {
  ManifestPage,
  OfflineAttempt,
  SyncItem,
  SyncRejection,
} from "@/lib/pwa/scanner-types";
import { parsePublicKeys, verifyToken, type PublicKeys } from "@/lib/qr/token";

import { lockScanEvent } from "./lib/check-in-access";
import { boundScanTime, compareScanOrder } from "./lib/sync-clock";
import { readManifestPage } from "./manifest";
import { offlineAttemptIdentitySchema, offlineAttemptSchema } from "./schemas";

type ScanActor = Identity & { scanAgent: boolean };
type ScanContext = {
  eventId: string;
  actor: ScanActor;
  receivedAt: Date;
  timeZone: string;
  days: CheckInDay[];
};
type PreparedAttempt = {
  attempt: OfflineAttempt;
  proof: { ok: true; nonce: string | null } | { ok: false; code: SyncRejection };
};

const rejection = (clientUuid: string, code: SyncRejection): SyncItem => ({
  clientUuid,
  outcome: "rejected",
  code,
});

async function prepareAttempt(
  input: unknown,
  keys: PublicKeys,
  eventId: string,
): Promise<PreparedAttempt | SyncItem> {
  const parsed = offlineAttemptSchema.safeParse(input);
  if (!parsed.success) {
    const identity = offlineAttemptIdentitySchema.safeParse(input);
    return rejection(identity.data?.clientUuid ?? "", "VALIDATION_FAILED");
  }
  const attempt = parsed.data;
  if (attempt.method === "manual") return { attempt, proof: { ok: true, nonce: null } };
  const verified = await verifyToken(attempt.token, keys);
  if (!verified.ok || verified.payload.registrationId !== attempt.registrationId)
    return { attempt, proof: { ok: false, code: "QR_INVALID" } };
  if (verified.payload.eventId !== eventId)
    return { attempt, proof: { ok: false, code: "QR_WRONG_EVENT" } };
  return { attempt, proof: { ok: true, nonce: verified.payload.nonce } };
}

const attemptColumns = {
  registrationId: checkIns.registrationId,
  eventDayId: checkIns.eventDayId,
  checkedInBy: checkIns.checkedInBy,
};

async function replayScan(tx: Transaction, context: ScanContext, attempt: OfflineAttempt) {
  const { clientUuid } = attempt;
  const ownsAttempt = (row: { registrationId: string; eventDayId: string; checkedInBy: string }) =>
    row.registrationId === attempt.registrationId &&
    row.eventDayId === attempt.eventDayId &&
    row.checkedInBy === context.actor.userId &&
    context.days.some((day) => day.id === row.eventDayId);
  const [prior] = await tx
    .select(attemptColumns)
    .from(checkIns)
    .where(eq(checkIns.clientUuid, clientUuid))
    .limit(1);
  if (prior)
    return ownsAttempt(prior)
      ? { clientUuid, outcome: "synced" as const }
      : rejection(clientUuid, "CONFLICT");

  const [duplicate] = await tx
    .select({
      registrationId: checkInDuplicates.registrationId,
      eventDayId: checkInDuplicates.eventDayId,
      checkedInBy: checkInDuplicates.checkedInBy,
      at: checkIns.checkedInAt,
      method: checkIns.method,
    })
    .from(checkInDuplicates)
    .innerJoin(checkIns, eq(checkIns.id, checkInDuplicates.winningCheckInId))
    .where(eq(checkInDuplicates.clientUuid, clientUuid))
    .limit(1);
  if (duplicate)
    return ownsAttempt(duplicate)
      ? {
          clientUuid,
          outcome: "duplicate" as const,
          at: duplicate.at.toISOString(),
          method: duplicate.method,
        }
      : rejection(clientUuid, "CONFLICT");
  return null;
}

const liveColumns = {
  id: checkIns.id,
  ...attemptColumns,
  checkedInAt: checkIns.checkedInAt,
  method: checkIns.method,
  receivedAt: checkIns.receivedAt,
  clientUuid: checkIns.clientUuid,
  deviceId: checkIns.deviceId,
};

async function syncOne(
  tx: Transaction,
  { attempt, proof }: PreparedAttempt,
  context: ScanContext,
): Promise<SyncItem> {
  const { clientUuid, registrationId, eventDayId, deviceId, method } = attempt;
  const { eventId, actor, receivedAt, timeZone, days } = context;
  const replay = await replayScan(tx, context, attempt);
  if (replay) return replay;
  if (!proof.ok) return rejection(clientUuid, proof.code);

  const checkedInAt = boundScanTime(new Date(attempt.scannedAt), receivedAt);
  const [registration] = await tx
    .select({
      eventId: registrations.eventId,
      status: registrations.status,
      nonce: registrations.qrNonce,
    })
    .from(registrations)
    .where(eq(registrations.id, registrationId))
    .limit(1);
  if (!registration || (proof.nonce !== null && registration.nonce !== proof.nonce))
    return rejection(clientUuid, "QR_INVALID");
  const dayIsValid =
    checkedInAt !== null &&
    chooseCheckInDay({
      days,
      timeZone,
      now: checkedInAt,
      requestedDayId: eventDayId,
      override: false,
    }).kind === "day";
  const eligibility = decideCheckIn({ registration, eventId, dayIsValid, existing: null });
  if (eligibility.outcome === "already_used") throw new Error("Unexpected scan eligibility result");
  if (eligibility.outcome !== "valid")
    return rejection(clientUuid, DECISION_CODES[eligibility.outcome]);
  if (!checkedInAt) return rejection(clientUuid, "NOT_EVENT_DAY");

  const incoming = {
    registrationId,
    eventDayId,
    deviceId,
    method,
    checkedInAt,
    receivedAt,
    checkedInBy: actor.userId,
    clientUuid,
  };
  const [winner] = await tx
    .select(liveColumns)
    .from(checkIns)
    .where(
      and(
        eq(checkIns.registrationId, registrationId),
        eq(checkIns.eventDayId, eventDayId),
        isNull(checkIns.removedAt),
      ),
    )
    .limit(1);

  let entityId: string;
  let result: SyncItem = { clientUuid, outcome: "synced" };
  if (!winner) {
    const [created] = await tx
      .insert(checkIns)
      .values(incoming)
      .onConflictDoNothing()
      .returning({ id: checkIns.id });
    if (!created) return rejection(clientUuid, "CONFLICT");
    entityId = created.id;
  } else {
    const { id: winningCheckInId, ...winningAttempt } = winner;
    if (compareScanOrder(incoming, winningAttempt) < 0) {
      // Keep the attendance ID stable for audit and reporting while preserving both attempts.
      await tx.insert(checkInDuplicates).values({ ...winningAttempt, winningCheckInId });
      await tx.update(checkIns).set(incoming).where(eq(checkIns.id, winningCheckInId));
      entityId = winningCheckInId;
    } else {
      const [duplicate] = await tx
        .insert(checkInDuplicates)
        .values({ ...incoming, winningCheckInId })
        .returning({ id: checkInDuplicates.id });
      if (!duplicate) throw new Error("Duplicate scan could not be recorded");
      entityId = duplicate.id;
      result = {
        clientUuid,
        outcome: "duplicate",
        at: winner.checkedInAt.toISOString(),
        method: winner.method,
      };
    }
  }

  if (method === "manual")
    await writeAudit(tx, {
      actorId: actor.userId,
      actorRole: actor.role,
      action: result.outcome === "synced" ? "check_in.manual" : "check_in.duplicate",
      entityType: result.outcome === "synced" ? "check_in" : "check_in_duplicate",
      entityId,
      metadata: { relatedId: registrationId },
    });
  return result;
}

export async function syncScans(
  db: Database,
  input: {
    eventId: string;
    actor: ScanActor;
    attempts: unknown[];
    cursor: string | null;
    receivedAt: Date;
    publicKeys: string;
  },
): Promise<{ results: SyncItem[]; manifest: ManifestPage }> {
  const { eventId, actor, receivedAt, publicKeys } = input;
  addBreadcrumb({ category: SCAN_SYNC_CATEGORY, data: { count: input.attempts.length } });
  const keys = parsePublicKeys(publicKeys);
  const prepared = await Promise.all(
    input.attempts.map((item) => prepareAttempt(item, keys, eventId)),
  );

  return db.transaction(async (tx) => {
    // Excludes other syncs and the live scanner, cancellation and check-in correction.
    const { timeZone } = await lockScanEvent(
      tx,
      eventId,
      actor.scanAgent ? actor.userId : null,
      "no key update",
    );
    const days = await listCheckInDays(tx, eventId);
    const context = { eventId, actor, receivedAt, timeZone, days };
    const results: SyncItem[] = [];
    for (const item of prepared) {
      if (!("attempt" in item)) {
        results.push(item);
        continue;
      }
      try {
        results.push(await tx.transaction((savepoint) => syncOne(savepoint, item, context)));
      } catch (error) {
        reportError(error, { action: "scan.syncItem" });
        results.push({ clientUuid: item.attempt.clientUuid, outcome: "retry" });
      }
    }

    const manifest = await readManifestPage(
      tx,
      eventId,
      actor,
      { cursor: input.cursor ?? undefined },
      publicKeys,
      true,
    );
    return { results, manifest };
  });
}
