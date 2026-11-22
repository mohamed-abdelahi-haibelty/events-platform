import { eq } from "drizzle-orm";
import type { Database } from "@/db";
import { user } from "@/db/schema/auth";
import type { Auth } from "@/lib/auth/create-auth";
import { fail, ok, type Result } from "@/lib/errors/result";
import type { GuardFailure } from "@/lib/safe-action";

export type Identity = { userId: string; role: "user" | "admin" };

export function isAccountSuspended(state: { banned: boolean | null; banExpires: Date | null }) {
  return state.banned === true && (!state.banExpires || state.banExpires.getTime() > Date.now());
}

/** Cache the session, not authorization: one indexed user lookup enforces revocation. */
export async function readSession(
  auth: Auth,
  db: Database,
  headers: Headers,
): Promise<Result<Identity, GuardFailure>> {
  const current = await auth.api.getSession({ headers });
  if (!current) return fail("UNAUTHENTICATED");
  const [state] = await db
    .select({
      role: user.role,
      banned: user.banned,
      banExpires: user.banExpires,
      revoked: user.sessionsRevokedAt,
    })
    .from(user)
    .where(eq(user.id, current.user.id))
    .limit(1);
  if (!state) return fail("UNAUTHENTICATED");
  if (isAccountSuspended({ banned: state.banned, banExpires: state.banExpires }))
    return fail("ACCOUNT_SUSPENDED");
  if (state.revoked && new Date(current.session.createdAt).getTime() <= state.revoked.getTime())
    return fail("UNAUTHENTICATED");
  return ok({ userId: current.user.id, role: state.role === "admin" ? "admin" : "user" });
}
export function adminAccess(identity: Identity): Result<Identity, GuardFailure> {
  return identity.role === "admin" ? ok(identity) : fail("FORBIDDEN");
}
