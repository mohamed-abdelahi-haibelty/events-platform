import "server-only";

import { purgeAuth } from "../auth/maintenance";
import { EMAIL } from "../config";
import { purgeEmail } from "../email/maintenance";
import { drainOutbox } from "../email/outbox";
import { runCronSteps, type CronStep } from "./run-steps";

/**
 * The once-a-day job (`/api/cron/daily`, scheduled in `vercel.json`). Later features
 * append their steps here; every step must be bounded.
 */
export const DAILY_STEPS: CronStep[] = [
  { name: "auth-purge", run: (now) => purgeAuth(now) },
  { name: "email-outbox", run: (now) => drainOutbox({ limit: EMAIL.cronBatchSize, now }) },
  { name: "email-purge", run: (now) => purgeEmail(now) },
];

export function runDailyCron(now: Date = new Date()) {
  return runCronSteps("daily", DAILY_STEPS, now);
}
