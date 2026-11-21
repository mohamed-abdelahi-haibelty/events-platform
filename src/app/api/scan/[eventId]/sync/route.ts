import { z } from "zod";

import { syncRequestSchema } from "@/features/scan/schemas";
import { requireEventAccess } from "@/lib/authz";
import { refreshReport } from "@/lib/cache/report-refresh";
import { SCAN_SYNC } from "@/lib/config";
import { publicEnv, serverEnv } from "@/lib/env";
import { AppError } from "@/lib/errors/app-error";
import { consumeRateLimit, rateLimitKey } from "@/lib/rate-limit";

const headers = { "Cache-Control": "private, no-store" };

export async function POST(request: Request, { params }: RouteContext<"/api/scan/[eventId]/sync">) {
  const site = request.headers.get("Sec-Fetch-Site");
  if (site && site !== "same-origin") return new Response(null, { status: 403, headers });
  if (!request.headers.get("Content-Type")?.startsWith("application/json"))
    return new Response(null, { status: 400, headers });

  const eventId = z.uuid().safeParse((await params).eventId);
  const body = syncRequestSchema.safeParse(await request.json().catch(() => null));
  if (!eventId.success || !body.success) return new Response(null, { status: 400, headers });
  const access = await requireEventAccess(eventId.data, "checkin");
  const account = request.headers.get("X-Scanner-Account");
  if (!access.ok || (account && account !== access.value.userId))
    return new Response(null, { status: 403, headers });

  const receivedAt = new Date();
  const [{ db }, { syncScans }] = await Promise.all([
    import("@/db"),
    import("@/features/scan/sync"),
  ]);
  const secret = serverEnv.BETTER_AUTH_SECRET;
  if (!secret) throw new Error("BETTER_AUTH_SECRET is not set");
  const limit = await consumeRateLimit(
    db,
    rateLimitKey("scan.sync", access.value.userId, secret),
    SCAN_SYNC.batchesPerMinute,
    60,
  );
  if (!limit.allowed) return new Response(null, { status: 429, headers });
  try {
    const result = await syncScans(db, {
      ...body.data,
      eventId: eventId.data,
      actor: access.value,
      receivedAt,
      publicKeys: publicEnv.NEXT_PUBLIC_QR_PUBLIC_KEYS ?? "",
    });
    await refreshReport(db, eventId.data, "route");
    return Response.json(result, { headers });
  } catch (error) {
    if (error instanceof AppError) return new Response(null, { status: 403, headers });
    throw error;
  }
}
