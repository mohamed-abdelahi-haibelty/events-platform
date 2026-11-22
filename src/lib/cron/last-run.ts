import { z } from "zod";

import type { Database } from "@/db";
import { appMeta } from "@/db/schema/app-meta";

import type { StepOutcome } from "./run-steps";

/** `app_meta` row holding the last daily run, for the administrator overview. */
export const CRON_RUN_KEY = "cron.daily.last_run";

const runSchema = z.object({
  at: z.iso.datetime(),
  ok: z.boolean(),
  durationMs: z.number().int().nonnegative(),
  steps: z.number().int().nonnegative(),
  /** Names of the steps that failed (step names are code, never data). */
  failed: z.array(z.string().max(80)).max(50),
});
export type CronRunSummary = z.infer<typeof runSchema>;

/** The summary written after each daily run: when, how long, which steps failed. */
export function summarizeCronRun(
  outcomes: readonly StepOutcome[],
  startedAt: Date,
  finishedAt: Date,
): CronRunSummary {
  return {
    at: finishedAt.toISOString(),
    ok: outcomes.every((outcome) => outcome.ok),
    durationMs: Math.max(0, finishedAt.getTime() - startedAt.getTime()),
    steps: outcomes.length,
    failed: outcomes.filter((outcome) => !outcome.ok).map((outcome) => outcome.step),
  };
}

export async function recordCronRun(db: Database, summary: CronRunSummary) {
  const value = JSON.stringify(runSchema.parse(summary));
  await db
    .insert(appMeta)
    .values({ key: CRON_RUN_KEY, value })
    .onConflictDoUpdate({ target: appMeta.key, set: { value, updatedAt: new Date() } });
}

/** A stored summary, or null when none was recorded (or it cannot be read). */
export function parseCronRun(value: string | null): CronRunSummary | null {
  if (!value) return null;
  try {
    const parsed = runSchema.safeParse(JSON.parse(value));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}
