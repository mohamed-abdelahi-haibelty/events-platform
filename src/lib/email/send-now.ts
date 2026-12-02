import "server-only";

import { db } from "@/db";

import type { Locale } from "../config";
import { serverEnv } from "../env";
import { reportError } from "../errors/report";
import { logger } from "../logger";
import { isRecipientAllowed, type Transport } from "./provider";
import { renderEmail, type EmailPayload } from "./templates";
import { defaultTransport } from "./transport";
import { countSend, uncountSend, usageDay } from "./usage";

export type SendNowResult =
  { status: "sent" } | { status: "suppressed" } | { status: "failed"; reason: string };

/** Emails that cannot wait for the outbox: a code, and the last word to an erased account. */
type ImmediateTemplate = "verification-code" | "account-deleted";

/**
 * Sends an email immediately, never queued behind other email (the deletion notice's
 * address must not be stored in the outbox). Counted for the day. Never throws.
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
    await countSend(db, day);
    const result = await transport({ ...rendered, to, template, payload });
    if (result.status === "sent") return { status: "sent" };
    // After a timeout the provider may have sent it: keep it counted.
    if (result.reason !== "timeout") await uncountSend(db, day);
    log.warn("email_send_failed", { reason: result.reason });
    return { status: "failed", reason: result.reason };
  } catch (error) {
    reportError(error, { boundary: "route" });
    return { status: "failed", reason: "unexpected" };
  }
}
