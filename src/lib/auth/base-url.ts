import { serverEnv } from "@/lib/env";

/** Deployment hostname comes from Vercel's environment, never from request headers. */
export function getAuthBaseURL() {
  const url =
    serverEnv.APP_ENV === "preview" && process.env.VERCEL_URL
      ? `https://${process.env.VERCEL_URL}`
      : serverEnv.BETTER_AUTH_URL;
  if (!url) throw new Error("BETTER_AUTH_URL is required for authentication");
  return new URL(url).origin;
}
