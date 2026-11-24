import { eq } from "drizzle-orm";
import { z } from "zod";

import type { Database } from "@/db";
import { appMeta } from "@/db/schema/app-meta";

const BACKUP_KEY = "backup.weekly.last_run";
const DAY = 86_400_000;

const stateSchema = z.object({
  at: z.iso.datetime(),
  outcome: z.enum(["running", "ok", "failed"]),
  lastSuccess: z.object({ at: z.iso.datetime(), bytes: z.number().int().positive() }).nullable(),
});
export type BackupState = z.infer<typeof stateSchema>;

export async function readBackupState(db: Database) {
  const [row] = await db
    .select({ value: appMeta.value })
    .from(appMeta)
    .where(eq(appMeta.key, BACKUP_KEY))
    .limit(1);
  if (!row) return null;
  try {
    return stateSchema.safeParse(JSON.parse(row.value)).data ?? null;
  } catch {
    return null;
  }
}

export async function writeBackupState(db: Database, state: BackupState) {
  const value = JSON.stringify(stateSchema.parse(state));
  await db
    .insert(appMeta)
    .values({ key: BACKUP_KEY, value })
    .onConflictDoUpdate({ target: appMeta.key, set: { value, updatedAt: new Date() } });
}

export function backupHealth(state: BackupState | null, now: Date) {
  return {
    failed:
      state?.outcome === "failed" ||
      (state?.outcome === "running" && now.getTime() - Date.parse(state.at) > 300_000),
    stale: !state?.lastSuccess || now.getTime() - Date.parse(state.lastSuccess.at) > 8 * DAY,
  };
}
