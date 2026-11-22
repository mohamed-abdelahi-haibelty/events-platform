"use server";

import { cookies } from "next/headers";

import { dataRequests } from "@/db/schema/data-requests";
import { writeAudit } from "@/lib/audit";
import { requireUser } from "@/lib/authz";
import { PRIVACY } from "@/lib/config";
import { publicEnv, serverEnv } from "@/lib/env";
import { ok } from "@/lib/errors/result";
import { createSafeAction } from "@/lib/safe-action";

import { checkFreshCode, sendFreshCode } from "./fresh-code";
import {
  DOWNLOAD_PROOF_COOKIE,
  DOWNLOAD_PROOF_PATH,
  signDownloadProof,
} from "./lib/download-proof";
import { dueAtFrom } from "./lib/requests";
import { freshCodeRequestSchema, freshCodeSchema } from "./schemas";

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
