import { createTranslator } from "next-intl";
import { connection } from "next/server";

import { isCronAuthorized } from "@/lib/authz/cron";
import { DEFAULT_LOCALE } from "@/lib/config";
import { serverEnv } from "@/lib/env";
import { errorResponse } from "@/lib/errors/http";
import { loadMessages } from "@/lib/i18n/messages";

/** The daily run sends at most a bounded batch of email; this is ample. */
export const maxDuration = 60;

/** Daily maintenance, called by Vercel Cron (`vercel.json`) with the cron secret. */
export async function GET(request: Request) {
  await connection();
  if (!isCronAuthorized(request.headers.get("authorization"), serverEnv.CRON_SECRET)) {
    const t = createTranslator({
      locale: DEFAULT_LOCALE,
      messages: await loadMessages(DEFAULT_LOCALE),
      namespace: "errors",
    });
    return errorResponse("UNAUTHENTICATED", t("UNAUTHENTICATED"));
  }
  // Loaded only once authorised: builds and refused calls never load the database client.
  const { runDailyCron } = await import("@/lib/cron/daily");
  const result = await runDailyCron();
  return Response.json(result, {
    status: result.ok ? 200 : 500,
    headers: { "Cache-Control": "no-store" },
  });
}
