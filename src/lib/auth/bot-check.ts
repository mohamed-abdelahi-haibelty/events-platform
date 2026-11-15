import "server-only";
import { serverEnv } from "@/lib/env";
import { getAuthBaseURL } from "./base-url";
import { TURNSTILE_TEST_SECRET, validateTurnstile, type TurnstileAction } from "./turnstile";

/**
 * Turnstile check for one form. Outside production the always-passing test secret
 * stands in when no key is configured; production without a key refuses (fails closed).
 */
export function passesBotCheck(token: string, action: TurnstileAction): Promise<boolean> {
  const testMode = serverEnv.APP_ENV !== "production";
  const secret = serverEnv.TURNSTILE_SECRET_KEY ?? (testMode ? TURNSTILE_TEST_SECRET : "");
  if (!secret) return Promise.resolve(false);
  return validateTurnstile(token, {
    secret,
    hostname: new URL(getAuthBaseURL()).hostname,
    action,
    testMode,
  });
}
