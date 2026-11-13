import "server-only";

import { v7 } from "uuid";

import { db } from "@/db";
import { testMailbox } from "@/db/test-support/test-mailbox";

import { logger } from "../logger";
import type { Transport } from "./provider";

/**
 * Development, test and e2e transport: the email is stored in `test_mailbox` instead
 * of being sent. Never selected in production (see `selectTransportKind`).
 */
export const testMailboxTransport: Transport = async (message) => {
  try {
    await db.insert(testMailbox).values({
      id: v7(),
      toAddress: message.to.trim().toLowerCase(),
      template: message.template,
      subject: message.subject,
      textBody: message.text,
      payload: message.payload,
    });
    return { status: "sent" };
  } catch {
    logger.warn("email_test_mailbox_unavailable", { template: message.template });
    return { status: "failed", kind: "retryable", reason: "test_mailbox_unavailable" };
  }
};
