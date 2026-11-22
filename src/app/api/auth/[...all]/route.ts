import { toNextJsHandler } from "better-auth/next-js";

/** Lazy import preserves database-free builds. Better Auth validates and authorizes endpoints. */
export async function GET(request: Request) {
  const path = new URL(request.url).pathname;
  if (path === "/api/auth/get-session") {
    const { requireUser } = await import("@/lib/authz");
    const access = await requireUser();
    if (!access.ok)
      return Response.json(null, { headers: { "Cache-Control": "private, no-store" } });
  } else if (path !== "/api/auth/ok") {
    return new Response(null, { status: 404 });
  }
  const { auth } = await import("@/lib/auth/server");
  return toNextJsHandler(auth).GET(request);
}
export async function POST() {
  return new Response(null, { status: 404 });
}
