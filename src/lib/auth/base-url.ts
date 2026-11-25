import { serverEnv } from "@/lib/env";

/**
 * Deployment hostname comes from Vercel's environment, never from request headers. A
 * preview uses its configured `BETTER_AUTH_URL` (the staging domain) when set, and its
 * own deployment address otherwise.
 */
export function getAuthBaseURL() {
  const url =
    serverEnv.APP_ENV === "preview" && !serverEnv.BETTER_AUTH_URL && process.env.VERCEL_URL
      ? `https://${process.env.VERCEL_URL}`
      : serverEnv.BETTER_AUTH_URL;
  if (!url) throw new Error("BETTER_AUTH_URL is required for authentication");
  return new URL(url).origin;
}
