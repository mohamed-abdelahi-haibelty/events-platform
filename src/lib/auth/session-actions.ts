"use server";

import { and, eq } from "drizzle-orm";
import { headers } from "next/headers";
import { z } from "zod";

import { session, user } from "@/db/schema/auth";
import { pushSubscriptions } from "@/db/schema/notifications";
import { fail, ok } from "@/lib/errors/result";
import { requireUser } from "@/lib/authz";
import { createSafeAction } from "@/lib/safe-action";

export const signOutAction = createSafeAction({
  name: "auth.signOut",
  schema: z.object({
    everywhere: z.boolean().default(false),
    /** This browser's push subscription: forgotten with the session. */
    pushEndpoint: z.url().max(2048).optional(),
  }),
  guard: requireUser,
  async handler({ everywhere, pushEndpoint }, { userId }) {
    const { auth } = await import("./server");
    const { db } = await import("@/db");
    if (!userId) return fail("UNAUTHENTICATED");
    if (pushEndpoint)
      await db
        .update(pushSubscriptions)
        .set({ revokedAt: new Date() })
        .where(
          and(eq(pushSubscriptions.userId, userId), eq(pushSubscriptions.endpoint, pushEndpoint)),
        );
    if (everywhere)
      await db.transaction(async (tx) => {
        await tx.update(user).set({ sessionsRevokedAt: new Date() }).where(eq(user.id, userId));
        await tx.delete(session).where(eq(session.userId, userId));
      });
    await auth.api.signOut({ headers: await headers() });
    return ok({ signedOut: true });
  },
});
