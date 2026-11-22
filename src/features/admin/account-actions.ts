"use server";

import { randomUUID } from "node:crypto";

import { requireAdmin } from "@/lib/authz";
import { changeUserAdministration } from "@/lib/authz/suspension";
import { ADMIN } from "@/lib/config";
import { AppError } from "@/lib/errors/app-error";
import { fail, ok } from "@/lib/errors/result";
import { consumeRateLimit } from "@/lib/rate-limit";
import { createSafeAction } from "@/lib/safe-action";
import { accountDecisionSchema } from "./account-schemas";

export const decideAccountAction = createSafeAction({
  name: "admin.decide_account",
  schema: accountDecisionSchema,
  guard: requireAdmin,
  async handler(input, { userId }) {
    if (!userId) return fail("UNAUTHENTICATED");
    const { db } = await import("@/db");
    const { decision, reason } = input;
    const notifications = decision === "suspend" ? await import("@/lib/email/outbox") : null;
    await changeUserAdministration(
      db,
      userId,
      input.userId,
      decision,
      reason,
      notifications
        ? async (tx, recipient) => {
            const limit = await consumeRateLimit(
              tx,
              `account-suspension:${userId}`,
              ADMIN.accountSuspensionsPerHour,
              3600,
            );
            if (!limit.allowed) throw new AppError("RATE_LIMITED");
            await notifications.enqueue(
              tx,
              "account-suspended",
              recipient.email,
              {},
              {
                locale: recipient.locale,
                priority: "notice",
                dedupeKey: `account.suspended:${input.userId}:${randomUUID()}`,
              },
            );
          }
        : undefined,
    );
    if (notifications) (await import("@/lib/email/kick")).kickOutbox();
    return ok(undefined);
  },
});
