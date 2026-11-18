import "server-only";

import { v7 } from "uuid";

import { db } from "@/db";
import { testMailbox } from "@/db/test-support/test-mailbox";

import { logger } from "../logger";
import type { PushTransport } from "./send";

/**
 * Browser-test transport: the push is stored in `test_mailbox` (template `push`, the
 * device endpoint as the address) instead of going to a push service. Selected only in
 * E2E test mode, which production refuses.
 */
export const capturePushTransport: PushTransport = async (target, payload) => {
  try {
    const parsed = JSON.parse(payload) as { title?: string; body?: string };
    await db.insert(testMailbox).values({
      id: v7(),
      toAddress: target.endpoint,
      template: "push",
      subject: parsed.title ?? "",
      textBody: parsed.body ?? "",
      payload: parsed,
    });
    return { status: "sent" };
  } catch {
    logger.warn("push_test_capture_unavailable");
    return { status: "failed", kind: "retryable", reason: "test_capture_unavailable" };
  }
};
