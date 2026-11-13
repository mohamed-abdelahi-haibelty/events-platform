import "server-only";

import { after } from "next/server";

import { EMAIL } from "../config";
import { reportError } from "../errors/report";
import { logger } from "../logger";
import { drainOutbox } from "./outbox";

/**
 * Sends a few queued emails right after the current response, when the budget allows.
 * Call it after a transaction that enqueued email. It never delays or fails the
 * response; whatever is not sent now is sent by the next kick or the daily cron.
 */
export function kickOutbox(): void {
  after(async () => {
    try {
      const summary = await drainOutbox({ limit: EMAIL.kickBatchSize });
      if (summary.processed > 0) logger.info("email_outbox_kicked", summary);
    } catch (error) {
      reportError(error, { boundary: "route" });
    }
  });
}
