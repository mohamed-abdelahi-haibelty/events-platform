"use server";

import { cookies, headers } from "next/headers";

import { dataRequests } from "@/db/schema/data-requests";
import { writeAudit } from "@/lib/audit";
import { requireUser } from "@/lib/authz";
import { PRIVACY } from "@/lib/config";
import { publicEnv, serverEnv } from "@/lib/env";
import { fail, ok } from "@/lib/errors/result";
import { redirect } from "@/lib/i18n/navigation";
import { createSafeAction } from "@/lib/safe-action";

import { checkFreshCode, sendFreshCode } from "./fresh-code";
import {
  DOWNLOAD_PROOF_COOKIE,
  DOWNLOAD_PROOF_PATH,
  signDownloadProof,
} from "./lib/download-proof";
import { dueAtFrom } from "./lib/requests";
import {
  accountDeletionSchema,
  freshCodeRequestSchema,
  freshCodeSchema,
  rectificationRequestSchema,
} from "./schemas";

const actorOf = (userId: string | null) => {
  if (!userId) throw new Error("Guarded action without a user");
  return userId;
};

/** Sends a one-time code to the account's address before a download or a deletion. */
export const requestPrivacyCodeAction = createSafeAction({
  name: "privacy.requestCode",
  schema: freshCodeRequestSchema,
  guard: requireUser,
  async handler(_input, { userId }) {
    const sent = await sendFreshCode(actorOf(userId));
    return sent.ok ? ok({ sent: true }) : sent;
  },
});

/**
 * A correct fresh code opens the download for ten minutes (a signed cookie read only
 * by the download route) and records a closed access request with its audit row.
 */
export const confirmDataDownloadAction = createSafeAction({
  name: "privacy.confirmDownload",
  schema: freshCodeSchema,
  guard: requireUser,
  async handler({ code }, { userId }) {
    const actorId = actorOf(userId);
    const secret = serverEnv.BETTER_AUTH_SECRET;
    if (!secret) throw new Error("BETTER_AUTH_SECRET is not set");
    const checked = await checkFreshCode(actorId, code);
    if (!checked.ok) return checked;
    const { db } = await import("@/db");
    const now = new Date();
    await db.transaction(async (tx) => {
      const [created] = await tx
        .insert(dataRequests)
        .values({
          userId: actorId,
          kind: "access",
          status: "closed",
          channel: "account",
          dueAt: dueAtFrom(now),
          closedAt: now,
          createdBy: actorId,
          createdAt: now,
        })
        .returning({ id: dataRequests.id });
      if (!created) throw new Error("Access request not stored");
      await writeAudit(tx, {
        actorId,
        actorRole: "user",
        action: "data_request.downloaded",
        entityType: "data_request",
        entityId: created.id,
        metadata: { to: "closed" },
      });
    });
    (await cookies()).set(
      DOWNLOAD_PROOF_COOKIE,
      signDownloadProof(actorId, now, PRIVACY.downloadSeconds, secret),
      {
        httpOnly: true,
        sameSite: "lax",
        secure: new URL(publicEnv.NEXT_PUBLIC_APP_URL).protocol === "https:",
        path: DOWNLOAD_PROOF_PATH,
        maxAge: PRIVACY.downloadSeconds,
      },
    );
    return ok({ expiresInSeconds: PRIVACY.downloadSeconds });
  },
});

/** After cancellations: the events' counters and reports show the released places. */
async function refreshCounts(eventIds: readonly string[]) {
  if (eventIds.length === 0) return;
  const [{ db }, { updateTag }, { eventCountTag }, { refreshReport }] = await Promise.all([
    import("@/db"),
    import("next/cache"),
    import("@/lib/cache/tags"),
    import("@/lib/cache/report-refresh"),
  ]);
  for (const eventId of new Set(eventIds)) {
    updateTag(eventCountTag(eventId));
    await refreshReport(db, eventId);
  }
}

/** Ends this browser's session; the deactivation already revoked every session server-side. */
async function signOutHere() {
  const { auth } = await import("@/lib/auth/server");
  try {
    await auth.api.signOut({ headers: await headers() });
  } catch {
    // The session row is already gone: the cookies are refused on the next request anyway.
  }
}

/**
 * The person asks for their account's deletion, after a fresh code. The account is
 * deactivated at once (signed out everywhere, upcoming registrations cancelled), unless
 * an organizer of it has upcoming events: then the request waits for an administrator.
 */
export const requestAccountDeletionAction = createSafeAction({
  name: "privacy.requestDeletion",
  schema: accountDeletionSchema,
  guard: requireUser,
  async handler({ code }, { userId, locale }) {
    const actorId = actorOf(userId);
    const checked = await checkFreshCode(actorId, code);
    if (!checked.ok) return checked;
    const [{ db }, { requestAccountDeletion }, { kickOutbox }] = await Promise.all([
      import("@/db"),
      import("./service"),
      import("@/lib/email/kick"),
    ]);
    const outcome = await requestAccountDeletion(db, {
      userId: actorId,
      channel: "account",
      actor: { id: actorId, role: "user" },
    });
    kickOutbox();
    await refreshCounts(outcome.cancelledEventIds);
    if (!outcome.manualReview) {
      // Signed out here too; the account pages are gone, so the confirmation is public.
      await signOutHere();
      redirect({ href: "/account-deleted", locale });
    }
    return ok({ manualReview: outcome.manualReview, dueAt: outcome.dueAt.toISOString() });
  },
});

/**
 * A correction of data already sent to organizers (snapshots do not follow profile
 * edits): recorded with its due date and acknowledged by email. Rate-limited per account.
 */
export const requestRectificationAction = createSafeAction({
  name: "privacy.requestRectification",
  schema: rectificationRequestSchema,
  guard: requireUser,
  async handler({ details }, { userId }) {
    const actorId = actorOf(userId);
    const secret = serverEnv.BETTER_AUTH_SECRET;
    if (!secret) throw new Error("BETTER_AUTH_SECRET is not set");
    const [{ db }, { createDataRequest }, { kickOutbox }, { consumeRateLimit, rateLimitKey }] =
      await Promise.all([
        import("@/db"),
        import("./service"),
        import("@/lib/email/kick"),
        import("@/lib/rate-limit"),
      ]);
    const allowed = await consumeRateLimit(
      db,
      rateLimitKey("data-request", actorId, secret),
      PRIVACY.requestsPerUserPerDay,
      86_400,
    );
    if (!allowed.allowed) return fail("RATE_LIMITED");
    const created = await createDataRequest(db, {
      userId: actorId,
      kind: "rectification",
      channel: "account",
      details,
      actor: { id: actorId, role: "user" },
    });
    kickOutbox();
    return ok({ dueAt: created.dueAt.toISOString() });
  },
});
