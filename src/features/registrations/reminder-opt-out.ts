import "server-only";

import { eq } from "drizzle-orm";

import type { Database } from "@/db";
import { user } from "@/db/schema/auth";
import { emailLinkUses } from "@/db/schema/email";
import type { Locale } from "@/lib/config";
import { dropQueuedReminders } from "@/lib/email/reminder-cleanup";

import { verifyOptOutToken } from "./lib/reminder-opt-out";
import { optOutSecret } from "./reminders";

export type OptOutOutcome = { status: "done" | "used" | "invalid"; locale: Locale | null };

/**
 * The reminder email's "turn off reminders" link, without login: a valid, unexpired link
 * signed for one user turns that user's reminders off and removes their queued ones, in
 * one transaction. Each link works once (its nonce is recorded); a forged, altered or
 * expired link changes nothing.
 */
export async function turnOffRemindersByLink(
  db: Database,
  token: string,
  now: Date = new Date(),
): Promise<OptOutOutcome> {
  const link = verifyOptOutToken(token, optOutSecret(), now);
  if (!link) return { status: "invalid", locale: null };
  return db.transaction(async (tx) => {
    const used = await tx
      .insert(emailLinkUses)
      .values({ nonce: link.nonce, expiresAt: link.expiresAt })
      .onConflictDoNothing()
      .returning({ nonce: emailLinkUses.nonce });
    if (used.length === 0) return { status: "used", locale: link.locale };
    const updated = await tx
      .update(user)
      .set({ remindersEnabled: false })
      .where(eq(user.id, link.userId))
      .returning({ id: user.id });
    if (updated.length === 0) return { status: "invalid", locale: link.locale };
    await dropQueuedReminders(tx, { userId: link.userId });
    return { status: "done", locale: link.locale };
  });
}
