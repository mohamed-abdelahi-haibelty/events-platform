import "server-only";

import { after } from "next/server";

import { EMAIL, PUSH } from "../config";
import { reportError } from "../errors/report";
import { logger } from "../logger";
import { drainOutbox } from "./outbox";

/**
 * Sends a few queued emails, then due web push, right after the current response (email
 * within its budget). Call it after a transaction that enqueued either. Email queued in
 * the last `EMAIL.kickFreshSeconds` (this request's) goes first, then the oldest backlog.
 * It never delays or fails the response; what is not sent now goes with the next kick
 * or the daily cron.
 */
export function kickOutbox(): void {
  const freshSince = new Date(Date.now() - EMAIL.kickFreshSeconds * 1000);
  after(async () => {
    try {
      const summary = await drainOutbox({ limit: EMAIL.kickBatchSize, freshSince });
      if (summary.processed > 0) logger.info("email_outbox_kicked", summary);
    } catch (error) {
      reportError(error, { boundary: "route" });
    }
    try {
      const { drainPushOutbox } = await import("../push/outbox");
      const summary = await drainPushOutbox({ limit: PUSH.kickBatchSize });
      if (summary.processed > 0) logger.info("push_outbox_kicked", summary);
    } catch (error) {
      reportError(error, { boundary: "route" });
    }
  });
}
