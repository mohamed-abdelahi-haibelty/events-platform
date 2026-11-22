import "server-only";

import { db } from "@/db";

import type { Locale } from "../config";
import { serverEnv } from "../env";
import { reportError } from "../errors/report";
import { logger } from "../logger";
import { isRecipientAllowed, type Transport } from "./provider";
import { renderEmail, type EmailPayload } from "./templates";
import { defaultTransport } from "./transport";
import { releaseSend, reserveSend, usageDay } from "./usage";

/** `budget_exhausted`: today's limit is reached; the caller tells the user (`EMAIL_DELAYED`). */
export type SendNowResult =
  | { status: "sent" }
  | { status: "suppressed" }
  | { status: "budget_exhausted" }
  | { status: "failed"; reason: string };

/** Emails that cannot wait for the outbox: a code, and the last word to an erased account. */
type ImmediateTemplate = "verification-code" | "account-deleted";

/**
 * Sends an email immediately: never queued behind other email, and still counted
 * against the daily budget (codes may use the reserve; the deletion notice may not,
 * since its address must not be stored in the outbox). Never throws.
 */
export async function sendNow<N extends ImmediateTemplate>(
  template: N,
  to: string,
  payload: EmailPayload<N>,
  locale: Locale,
  { transport = defaultTransport(), now = new Date() }: { transport?: Transport; now?: Date } = {},
): Promise<SendNowResult> {
  const log = logger.child({ template });
  try {
    if (!isRecipientAllowed(serverEnv, to)) {
      log.info("email_suppressed");
      return { status: "suppressed" };
    }
    const rendered = await renderEmail(template, payload, locale, {
      recipient: to,
      requestedAt: now,
    });
    const day = usageDay(now);
    if (!(await reserveSend(db, template === "verification-code" ? "code" : "queued", day))) {
      log.warn("email_budget_exhausted");
      return { status: "budget_exhausted" };
    }
    const result = await transport({ ...rendered, to, template, payload });
    if (result.status === "sent") return { status: "sent" };
    // After a timeout the provider may have sent it: keep it counted, to stay under the cap.
    if (result.reason !== "timeout") await releaseSend(db, day);
    log.warn("email_send_failed", { reason: result.reason });
    return { status: "failed", reason: result.reason };
  } catch (error) {
    reportError(error, { boundary: "route" });
    return { status: "failed", reason: "unexpected" };
  }
}
