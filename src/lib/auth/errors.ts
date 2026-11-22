import { APIError } from "better-auth/api";
import { fail } from "@/lib/errors/result";

/** Never expose Better Auth/provider messages or return the session token to a form. */
export function authFailure(error: unknown) {
  if (!(error instanceof APIError)) throw error;
  switch (error.body?.code) {
    case "OTP_EXPIRED":
      return fail("CODE_EXPIRED");
    case "INVALID_OTP":
    case "TOO_MANY_ATTEMPTS":
      return fail("CODE_INVALID");
    case "BANNED_USER":
      return fail("ACCOUNT_SUSPENDED");
    case "ACCOUNT_DEACTIVATED":
      return fail("ACCOUNT_DEACTIVATED");
    case "EMAIL_DELAYED":
      return fail("EMAIL_DELAYED");
    default:
      throw error;
  }
}
