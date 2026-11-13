"use server";

import { eq } from "drizzle-orm";
import { headers } from "next/headers";
import { z } from "zod";

import { session, user } from "@/db/schema/auth";
import { fail, ok } from "@/lib/errors/result";
import { createSafeAction } from "@/lib/safe-action";

export const signOutAction = createSafeAction({
  name: "auth.signOut",
  schema: z.object({ everywhere: z.boolean().default(false) }),
  async guard() {
    const { auth } = await import("./server");
    const current = await auth.api.getSession({
      headers: await headers(),
      query: { disableCookieCache: true },
    });
    return current ? ok({ userId: current.user.id }) : fail("UNAUTHENTICATED");
  },
  async handler({ everywhere }, { userId }) {
    const { auth } = await import("./server");
    const { db } = await import("@/db");
    if (!userId) return fail("UNAUTHENTICATED");
    if (everywhere)
      await db.transaction(async (tx) => {
        await tx.update(user).set({ sessionsRevokedAt: new Date() }).where(eq(user.id, userId));
        await tx.delete(session).where(eq(session.userId, userId));
      });
    await auth.api.signOut({ headers: await headers() });
    return ok({ signedOut: true });
  },
});
