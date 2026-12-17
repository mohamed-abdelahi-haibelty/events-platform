"use server";

import { requireEventAccess, requireUser } from "@/lib/authz";
import { serverEnv } from "@/lib/env";
import { fail } from "@/lib/errors/result";
import { consumeRateLimit, rateLimitKey } from "@/lib/rate-limit";
import { createSafeAction } from "@/lib/safe-action";

import { inviteScanAgentSchema, revokeScanAgentSchema } from "./schemas";

/** Invitations and resends share one budget: both send email. */
async function consumeInviteBudget(userId: string) {
  const secret = serverEnv.BETTER_AUTH_SECRET;
  if (!secret) throw new Error("BETTER_AUTH_SECRET is not set");
  const { db } = await import("@/db");
  return consumeRateLimit(db, rateLimitKey("scan_agent.invite", userId, secret), 20, 3600);
}

async function requireStaffManager({ eventId }: { eventId: string }) {
  const access = await requireEventAccess(eventId, "manage");
  if (access.ok && !access.value.organizerId) return fail("FORBIDDEN");
  return access;
}

export const inviteScanAgentAction = createSafeAction({
  name: "scan_agent.invite",
  schema: inviteScanAgentSchema,
  guard: requireStaffManager,
  async handler(input, { locale }) {
    const actor = await requireUser();
    if (!actor.ok) return actor;
    const [{ db }, { inviteScanAgent }] = await Promise.all([import("@/db"), import("./staff")]);
    const rate = await consumeInviteBudget(actor.value.userId);
    if (!rate.allowed) return fail("RATE_LIMITED");
    const result = await inviteScanAgent(db, { ...input, actor: actor.value, locale });
    if (result.ok) (await import("@/lib/email/kick")).kickOutbox();
    return result;
  },
});

export const resendScanAgentInviteAction = createSafeAction({
  name: "scan_agent.reinvite",
  schema: revokeScanAgentSchema,
  guard: requireStaffManager,
  async handler(input, { locale }) {
    const actor = await requireUser();
    if (!actor.ok) return actor;
    const rate = await consumeInviteBudget(actor.value.userId);
    if (!rate.allowed) return fail("RATE_LIMITED");
    const [{ db }, { resendScanAgentInvite }] = await Promise.all([
      import("@/db"),
      import("./staff"),
    ]);
    const result = await resendScanAgentInvite(db, { ...input, actor: actor.value, locale });
    if (result.ok && result.value.queued) (await import("@/lib/email/kick")).kickOutbox();
    return result;
  },
});

export const revokeScanAgentAction = createSafeAction({
  name: "scan_agent.revoke",
  schema: revokeScanAgentSchema,
  guard: requireStaffManager,
  async handler(input) {
    const actor = await requireUser();
    if (!actor.ok) return actor;
    const [{ db }, { revokeScanAgent }] = await Promise.all([import("@/db"), import("./staff")]);
    return revokeScanAgent(db, { ...input, actor: actor.value });
  },
});
