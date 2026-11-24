import "server-only";

import { createTranslator } from "next-intl";
import { and, eq, isNull, sql } from "drizzle-orm";
import type { z } from "zod";

import { user } from "@/db/schema/auth";
import { notificationPreferences, notifications } from "@/db/schema/notifications";
import { requireUser } from "@/lib/authz";
import { DEFAULT_LOCALE, PUSH } from "@/lib/config";
import { serverEnv } from "@/lib/env";
import type { ErrorCode } from "@/lib/errors/codes";
import { errorResponse } from "@/lib/errors/http";
import { loadMessages } from "@/lib/i18n/messages";
import { consumeRateLimit, rateLimitKey } from "@/lib/rate-limit";

import { deviceLabel } from "./lib/device-label";
import { emptySchema, notificationIdSchema, resubscribePushSchema } from "./schemas";
import { savePushSubscription } from "./subscriptions";

async function refuse(code: ErrorCode) {
  const t = createTranslator({
    locale: DEFAULT_LOCALE,
    messages: await loadMessages(DEFAULT_LOCALE),
    namespace: "errors",
  });
  return errorResponse(code, t(code));
}

/** Requests from the worker or a page script: same origin, JSON, a signed-in session. */
async function readRequest<S extends z.ZodType>(request: Request, schema: S) {
  const site = request.headers.get("sec-fetch-site");
  if ((site && site !== "same-origin") || !request.headers.get("content-type")?.includes("json"))
    return { response: await refuse("FORBIDDEN") } as const;
  const actor = await requireUser();
  if (!actor.ok) return { response: await refuse(actor.code) } as const;
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return { response: await refuse("VALIDATION_FAILED") } as const;
  return { userId: actor.value.userId, input: parsed.data as z.infer<S> } as const;
}

/** The browser renewed its push subscription (`pushsubscriptionchange`). */
export async function handleResubscribe(request: Request): Promise<Response> {
  const read = await readRequest(request, resubscribePushSchema);
  if ("response" in read) return read.response;
  const { db } = await import("@/db");
  const secret = serverEnv.BETTER_AUTH_SECRET;
  if (!secret) throw new Error("BETTER_AUTH_SECRET is not set");
  const limited = !(
    await consumeRateLimit(
      db,
      rateLimitKey("push-subscribe", read.userId, secret),
      PUSH.subscribesPerHour,
      3600,
    )
  ).allowed;
  if (limited) return refuse("RATE_LIMITED");
  const [owner] = await db
    .select({ locale: user.locale })
    .from(user)
    .where(eq(user.id, read.userId))
    .limit(1);
  const saved = await savePushSubscription(db, {
    userId: read.userId,
    endpoint: read.input.subscription.endpoint,
    p256dh: read.input.subscription.keys.p256dh,
    auth: read.input.subscription.keys.auth,
    label: deviceLabel(request.headers.get("user-agent")),
    locale: owner?.locale ?? DEFAULT_LOCALE,
    timeZone: read.input.timeZone,
    oldEndpoint: read.input.oldEndpoint,
  });
  if (!saved.id) return refuse("FORBIDDEN");
  return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
}

/** A notification was clicked: marked read, and counted (category only). */
export async function handleOpened(request: Request): Promise<Response> {
  const read = await readRequest(request, notificationIdSchema);
  if ("response" in read) return read.response;
  const { db } = await import("@/db");
  const [opened] = await db
    .update(notifications)
    .set({ readAt: new Date() })
    .where(
      and(
        eq(notifications.id, read.input.id),
        eq(notifications.userId, read.userId),
        isNull(notifications.readAt),
      ),
    )
    .returning({ category: notifications.category });
  if (opened) {
    const { trackServer } = await import("@/lib/analytics/server");
    trackServer(request.headers.get("dnt"), "push_clicked", { category: opened.category });
  }
  return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
}

/** "Pas maintenant": counted, so the sheet waits 30 days and stops after three. */
export async function handlePromptDismissed(request: Request): Promise<Response> {
  const read = await readRequest(request, emptySchema);
  if ("response" in read) return read.response;
  const { db } = await import("@/db");
  const now = new Date();
  await db
    .insert(notificationPreferences)
    .values({ userId: read.userId, pushPromptDismissCount: 1, pushPromptDismissedAt: now })
    .onConflictDoUpdate({
      target: notificationPreferences.userId,
      set: {
        pushPromptDismissCount: sql`least(${notificationPreferences.pushPromptDismissCount} + 1, 100)`,
        pushPromptDismissedAt: now,
      },
    });
  return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
}
