import { toNextJsHandler } from "better-auth/next-js";

/** Lazy import preserves database-free builds. Better Auth validates and authorizes endpoints. */
export async function GET(request: Request) {
  const { auth } = await import("@/lib/auth/server");
  return toNextJsHandler(auth).GET(request);
}
export async function POST(request: Request) {
  const { auth } = await import("@/lib/auth/server");
  return toNextJsHandler(auth).POST(request);
}
