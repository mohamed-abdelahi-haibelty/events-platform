import { z } from "zod";

import { requireEventAccess } from "@/lib/authz";
import { publicEnv } from "@/lib/env";
import { AppError } from "@/lib/errors/app-error";

import { manifestQuerySchema } from "@/features/scan/schemas";

const headers = { "Cache-Control": "private, no-store" };

export async function GET(
  request: Request,
  { params }: RouteContext<"/api/scan/[eventId]/manifest">,
) {
  const eventId = z.uuid().safeParse((await params).eventId);
  const { searchParams } = new URL(request.url);
  const query = manifestQuerySchema.safeParse(Object.fromEntries(searchParams));
  if (!eventId.success || !query.success) return new Response(null, { status: 400, headers });
  const access = await requireEventAccess(eventId.data, "checkin");
  const account = request.headers.get("X-Scanner-Account");
  if (!access.ok || (account && account !== access.value.userId))
    return new Response(null, { status: 403, headers });

  const [{ db }, { readManifestPage }] = await Promise.all([
    import("@/db"),
    import("@/features/scan/manifest"),
  ]);
  try {
    const page = await db.transaction((tx) =>
      readManifestPage(
        tx,
        eventId.data,
        access.value,
        query.data,
        publicEnv.NEXT_PUBLIC_QR_PUBLIC_KEYS ?? "",
      ),
    );
    return Response.json(page, { headers });
  } catch (error) {
    if (error instanceof AppError) return new Response(null, { status: 403, headers });
    throw error;
  }
}
