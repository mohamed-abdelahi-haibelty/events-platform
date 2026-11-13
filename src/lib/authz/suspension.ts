import { eq } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "@/db";
import { session, user } from "@/db/schema/auth";
import { writeAudit } from "@/lib/audit";
import { AppError } from "@/lib/errors/app-error";

/** The admin plugin's ban fields, plus immediate cache revocation and atomic audit. */
export async function suspendUser(db: Database, actorId: string, userId: string, reason: string) {
  const input = z
    .object({ actorId: z.uuid(), userId: z.uuid(), reason: z.string().trim().min(1).max(500) })
    .parse({ actorId, userId, reason });
  await db.transaction(async (tx) => {
    const [actor] = await tx
      .select({ role: user.role, banned: user.banned })
      .from(user)
      .where(eq(user.id, input.actorId))
      .limit(1)
      .for("update");
    if (!actor || actor.role !== "admin" || actor.banned) throw new AppError("FORBIDDEN");
    const changed = await tx
      .update(user)
      .set({
        banned: true,
        banReason: input.reason,
        banExpires: null,
        sessionsRevokedAt: new Date(),
      })
      .where(eq(user.id, input.userId))
      .returning({ id: user.id });
    if (!changed.length) throw new AppError("NOT_FOUND");
    await tx.delete(session).where(eq(session.userId, input.userId));
    await writeAudit(tx, {
      actorId: input.actorId,
      actorRole: "admin",
      action: "account.suspended",
      entityType: "user",
      entityId: input.userId,
    });
  });
}
