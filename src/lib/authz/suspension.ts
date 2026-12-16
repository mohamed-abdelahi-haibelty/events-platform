import { and, eq, ne, sql } from "drizzle-orm";
import { z } from "zod";
import type { Database, Transaction } from "@/db";
import { session, user } from "@/db/schema/auth";
import { writeAudit } from "@/lib/audit";
import { ADMIN } from "@/lib/config";
import { AppError } from "@/lib/errors/app-error";
import { isAccountSuspended } from "./session";

type AccountDecision = "suspend" | "reactivate" | "grant_admin" | "revoke_admin";
type SuspensionRecipient = { email: string; locale: (typeof user.$inferSelect)["locale"] };
const actions = {
  suspend: "account.suspended",
  reactivate: "account.reactivated",
  grant_admin: "account.admin_promoted",
  revoke_admin: "account.admin_revoked",
} as const;

const accountState = {
  role: user.role,
  banned: user.banned,
  banExpires: user.banExpires,
  email: user.email,
  locale: user.locale,
};

/** Applies the Better Auth fields, cookie revocation, audit, and optional notice together. */
export async function changeUserAdministration(
  db: Database,
  actorId: string,
  userId: string,
  decision: AccountDecision,
  reason: string,
  onSuspend?: (tx: Transaction, recipient: SuspensionRecipient) => Promise<void>,
) {
  await db.transaction(async (tx) => {
    // Serialize account administration so cross-suspensions or cross-demotions
    // cannot both act on stale administrator privileges.
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtextextended('account-administration', 0))`,
    );
    const [actor] = await tx
      .select(accountState)
      .from(user)
      .where(eq(user.id, actorId))
      .limit(1)
      .for("update");
    if (actor?.role !== "admin" || isAccountSuspended(actor)) throw new AppError("FORBIDDEN");
    const [target] = await tx
      .select(accountState)
      .from(user)
      .where(eq(user.id, userId))
      .limit(1)
      .for("update");
    if (!target) throw new AppError("NOT_FOUND");
    // An administrator never suspends or demotes themselves: it would end their own access.
    if ((decision === "revoke_admin" || decision === "suspend") && actorId === userId)
      throw new AppError("FORBIDDEN");

    const suspended = isAccountSuspended(target);
    // Someone else decided first: say what the account is now, not just "impossible".
    if (decision === "suspend" && suspended) throw new AppError("ACCOUNT_ALREADY_SUSPENDED");
    if (decision === "reactivate" && !suspended) throw new AppError("ACCOUNT_NOT_SUSPENDED");
    if (
      (decision === "grant_admin" && target.role === "admin") ||
      (decision === "revoke_admin" && target.role !== "admin")
    )
      throw new AppError("ACCOUNT_ROLE_CHANGED");
    if (
      target.role === "admin" &&
      !suspended &&
      (decision === "revoke_admin" || decision === "suspend")
    ) {
      const [other] = await tx
        .select({ id: user.id })
        .from(user)
        .where(
          and(
            eq(user.role, "admin"),
            ne(user.id, userId),
            sql`not (${user.banned} is true and (${user.banExpires} is null or ${user.banExpires} > (now() at time zone 'UTC')))`,
          ),
        )
        .limit(1);
      if (!other) throw new AppError("CONFLICT");
    }

    if (decision === "suspend" || decision === "reactivate") {
      const banning = decision === "suspend";
      await tx
        .update(user)
        .set({
          banned: banning,
          banReason: banning ? reason : null,
          banExpires: null,
          sessionsRevokedAt: new Date(),
        })
        .where(eq(user.id, userId));
      await tx.delete(session).where(eq(session.userId, userId));
      if (banning && onSuspend) await onSuspend(tx, target);
    } else {
      await tx
        .update(user)
        .set({ role: decision === "grant_admin" ? "admin" : "user" })
        .where(eq(user.id, userId));
    }
    await writeAudit(tx, {
      actorId,
      actorRole: "admin",
      action: actions[decision],
      entityType: "user",
      entityId: userId,
      metadata: { reason },
    });
  });
}

export async function suspendUser(db: Database, actorId: string, userId: string, reason: string) {
  const input = z
    .object({
      actorId: z.uuid(),
      userId: z.uuid(),
      reason: z.string().trim().min(ADMIN.reasonMinLength).max(ADMIN.reasonMaxLength),
    })
    .parse({ actorId, userId, reason });
  await changeUserAdministration(db, input.actorId, input.userId, "suspend", input.reason);
}
