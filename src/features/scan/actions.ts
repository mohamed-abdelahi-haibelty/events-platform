"use server";

import { headers } from "next/headers";

import { trackServer } from "@/lib/analytics/server";
import { requireEventAccess, requireUser } from "@/lib/authz";
import { publicEnv, serverEnv } from "@/lib/env";
import { fail } from "@/lib/errors/result";
import { consumeRateLimit, rateLimitKey } from "@/lib/rate-limit";
import { refreshReport } from "@/lib/cache/report-refresh";
import { createSafeAction } from "@/lib/safe-action";

import { scanCheckInSchema } from "./schemas";

const SCANS_PER_MINUTE = 90;

export const scanCheckInAction = createSafeAction({
  name: "scan.check_in",
  schema: scanCheckInSchema,
  guard: requireUser,
  async handler(input) {
    const actor = await requireEventAccess(input.eventId, "scan");
    if (!actor.ok) return actor;
    const secret = serverEnv.BETTER_AUTH_SECRET;
    if (!secret) throw new Error("BETTER_AUTH_SECRET is not set");
    const [{ db }, { validateScan }] = await Promise.all([import("@/db"), import("./validate")]);
    const limit = await consumeRateLimit(
      db,
      rateLimitKey("scan.check_in", actor.value.userId, secret),
      SCANS_PER_MINUTE,
      60,
    );
    if (!limit.allowed) return fail("RATE_LIMITED");
    const result = await validateScan(db, input, actor.value, publicEnv.NEXT_PUBLIC_QR_PUBLIC_KEYS);
    if (result.ok && result.value.outcome === "valid") await refreshReport(db, input.eventId);
    trackServer((await headers()).get("dnt"), "scan_result", {
      outcome: result.ok ? result.value.outcome : "invalid",
    });
    return result;
  },
});
