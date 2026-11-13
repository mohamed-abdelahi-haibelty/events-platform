import { reportError } from "../errors/report";
import { logger } from "../logger";

/** One unit of scheduled work. Returns counts only (logged and returned to the caller). */
export type CronStep = {
  name: string;
  run: (now: Date) => Promise<Record<string, number>>;
};

export type StepOutcome = { step: string; ok: boolean; durationMs: number } & Record<
  string,
  number | string | boolean
>;

/**
 * Runs the steps in order, each isolated: a failing step is reported to error
 * monitoring and the following steps still run. Logs one summary line per run.
 */
export async function runCronSteps(
  job: string,
  steps: readonly CronStep[],
  now: Date,
): Promise<{ ok: boolean; steps: StepOutcome[] }> {
  const started = Date.now();
  const outcomes: StepOutcome[] = [];
  for (const step of steps) {
    const stepStarted = Date.now();
    try {
      const counts = await step.run(now);
      outcomes.push({ ...counts, step: step.name, ok: true, durationMs: Date.now() - stepStarted });
    } catch (error) {
      reportError(error, { boundary: "route", route: `/api/cron/${job}` });
      outcomes.push({ step: step.name, ok: false, durationMs: Date.now() - stepStarted });
    }
  }
  const failed = outcomes.filter((outcome) => !outcome.ok).length;
  logger.info("cron_run_completed", {
    job,
    processed: outcomes.length,
    succeeded: outcomes.length - failed,
    failed,
    durationMs: Date.now() - started,
    steps: outcomes,
  });
  return { ok: failed === 0, steps: outcomes };
}
