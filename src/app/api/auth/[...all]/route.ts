import { toNextJsHandler } from "better-auth/next-js";

/** Lazy import preserves database-free builds. Better Auth validates and authorizes endpoints. */
export async function GET(request: Request) {
  if (!new Set(["/api/auth/ok", "/api/auth/get-session"]).has(new URL(request.url).pathname))
    return new Response(null, { status: 404 });
  const { auth } = await import("@/lib/auth/server");
  return toNextJsHandler(auth).GET(request);
}
export async function POST() {
  return new Response(null, { status: 404 });
}
