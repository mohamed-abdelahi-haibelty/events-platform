import { z } from "zod";

const responseSchema = z.object({
  success: z.boolean(),
  hostname: z.string().optional(),
  action: z.string().optional(),
});
export type TurnstileAction = "sign-in" | "organizer-application" | "sponsor-inquiry";
export const TURNSTILE_TEST_SITE_KEY = "1x00000000000000000000AA";
export const TURNSTILE_TEST_SECRET = "1x0000000000000000000000000000000AA";

/** Cloudflare tokens are one-use; never log a token or provider response. */
export async function validateTurnstile(
  token: string,
  options: {
    secret: string;
    hostname: string;
    /** The widget's action: a token issued for one form is not accepted by another. */
    action: TurnstileAction;
    testMode?: boolean;
    fetch?: typeof fetch;
  },
) {
  if (!token || token.length > 2048) return false;
  try {
    const response = await (options.fetch ?? fetch)(
      "https://challenges.cloudflare.com/turnstile/v0/siteverify",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ secret: options.secret, response: token }),
        signal: AbortSignal.timeout(5000),
        cache: "no-store",
      },
    );
    if (!response.ok) return false;
    const result = responseSchema.safeParse(await response.json());
    if (!result.success || !result.data.success) return false;
    if (options.testMode && options.secret === TURNSTILE_TEST_SECRET) return true;
    return result.data.hostname === options.hostname && result.data.action === options.action;
  } catch {
    return false;
  }
}
