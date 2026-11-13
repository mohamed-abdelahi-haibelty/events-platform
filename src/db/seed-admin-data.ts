import { eq } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "./index";
import { user } from "./schema/auth";
import { writeAudit } from "../lib/audit";

/** Promotes only an existing, verified account; never creates an unverified admin. */
export async function seedAdmin(db: Database, email: string) {
  const normalized = z.email().max(254).parse(email).toLowerCase();
  return db.transaction(async (tx) => {
    const [account] = await tx
      .select({ id: user.id, role: user.role, verified: user.emailVerified, banned: user.banned })
      .from(user)
      .where(eq(user.email, normalized))
      .limit(1)
      .for("update");
    if (!account || !account.verified || account.banned)
      throw new Error("Administrator must first sign in and must not be suspended");
    if (account.role === "admin") return false;
    await tx
      .update(user)
      .set({ role: "admin", sessionsRevokedAt: new Date() })
      .where(eq(user.id, account.id));
    await writeAudit(tx, {
      actorId: null,
      actorRole: "system",
      action: "account.admin_promoted",
      entityType: "user",
      entityId: account.id,
    });
    return true;
  });
}
