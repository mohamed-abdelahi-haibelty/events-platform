import { z } from "zod";

/** Enforced for hosted builds; local unit tests and database-free builds remain usable. */
export function requireAuthEnv(source: Record<string, string | undefined>) {
  const schema = z.object({
    BETTER_AUTH_SECRET: z.string().min(32),
    TURNSTILE_SECRET_KEY: z.string().min(1),
    NEXT_PUBLIC_TURNSTILE_SITE_KEY: z.string().min(1),
  });
  if (!schema.safeParse(source).success)
    throw new Error("Authentication deployment variables are missing or invalid");
  if (source.APP_ENV === "production") {
    if (!z.url({ protocol: /^https$/ }).safeParse(source.BETTER_AUTH_URL).success)
      throw new Error("Production BETTER_AUTH_URL must be HTTPS");
    if (
      /^[123]x0+/.test(source.TURNSTILE_SECRET_KEY ?? "") ||
      /^[123]x0+/.test(source.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? "")
    )
      throw new Error("Turnstile test keys must never be used in production");
  }
}
