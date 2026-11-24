import "server-only";

import { del, list, put } from "@vercel/blob";
import { Pool } from "pg";

import type { Database } from "@/db";

import { serverEnv } from "../env";
import { reportError } from "../errors/report";
import { isoWeekKey } from "../usage/thresholds";
import { encryptedArchive } from "./sql-archive";
import { readBackupState, writeBackupState } from "./status";

const PREFIX = "backups/events-";
const validPath = /^backups\/events-\d{4}-W\d{2}\.sql\.gz\.age$/;
const KEEP = 8;
const MAX_BYTES = 100 * 1024 * 1024;
const DEADLINE_MS = 240_000;
const LOCK_ID = 953073612;

export function expiredBackups(pathnames: readonly string[]) {
  return pathnames
    .filter((name) => validPath.test(name))
    .toSorted()
    .reverse()
    .slice(KEEP);
}

export async function runWeeklyBackup(db: Database, now = new Date()) {
  const previous = await readBackupState(db);
  const lastSuccess = previous?.lastSuccess ?? null;
  const at = now.toISOString();
  const week = isoWeekKey(now);
  if (previous?.outcome === "ok" && lastSuccess && isoWeekKey(new Date(lastSuccess.at)) === week)
    return { ok: true as const, skipped: true as const };

  const {
    BACKUP_DATABASE_URL: url,
    BACKUP_AGE_RECIPIENT: recipient,
    BLOB_READ_WRITE_TOKEN: token,
  } = serverEnv;
  const deadline = AbortSignal.timeout(DEADLINE_MS);
  let pool: Pool | undefined;
  try {
    if (!url || !recipient || !token) throw new Error("Weekly backup is not configured");
    pool = new Pool({
      connectionString: url,
      max: 1,
      connectionTimeoutMillis: 10_000,
      statement_timeout: 60_000,
    });
    const client = await pool.connect();
    let bytes = 0;
    try {
      await client.query("begin isolation level repeatable read read only");
      const {
        rows: [lock],
      } = await client.query<{ locked: boolean }>(
        "select pg_try_advisory_xact_lock($1) as locked",
        [LOCK_ID],
      );
      if (!lock?.locked) return { ok: true as const, skipped: true as const };
      const current = await readBackupState(db);
      if (
        current?.outcome === "ok" &&
        current.lastSuccess &&
        isoWeekKey(new Date(current.lastSuccess.at)) === week
      )
        return { ok: true as const, skipped: true as const };
      await writeBackupState(db, { at, outcome: "running", lastSuccess });
      const encrypted = await encryptedArchive(client, recipient, deadline);
      const bounded = encrypted.pipeThrough(
        new TransformStream<Uint8Array, Uint8Array>({
          transform(chunk, controller) {
            deadline.throwIfAborted();
            bytes += chunk.byteLength;
            if (bytes > MAX_BYTES) throw new Error("Encrypted backup exceeds storage budget");
            controller.enqueue(chunk);
          },
        }),
      );
      await put(`${PREFIX}${week}.sql.gz.age`, bounded, {
        access: "private",
        allowOverwrite: true,
        multipart: true,
        contentType: "application/octet-stream",
        abortSignal: deadline,
        token,
      });
      const listing = await list({ prefix: PREFIX, token, limit: 100, abortSignal: deadline });
      if (listing.hasMore) throw new Error("Backup listing exceeds retention scan budget");
      const expired = expiredBackups(listing.blobs.map((blob) => blob.pathname));
      if (expired.length) await del(expired, { token, abortSignal: deadline });
      const completedAt = new Date().toISOString();
      await writeBackupState(db, {
        at: completedAt,
        outcome: "ok",
        lastSuccess: { at: completedAt, bytes },
      });
      return { ok: true as const, bytes, at: completedAt };
    } finally {
      // Closing this dedicated connection also releases the transaction snapshot and lock.
      client.release(true);
    }
  } catch (error) {
    await writeBackupState(db, { at, outcome: "failed", lastSuccess }).catch(
      (writeError: unknown) => {
        reportError(writeError, { boundary: "route" });
      },
    );
    reportError(error, { boundary: "route" });
    return { ok: false as const };
  } finally {
    await pool?.end();
  }
}
