import { safeRedirect } from "@/lib/auth/safe-redirect";
/** Return paths may already be localized; onboarding must never return to itself. */
export function profileReturnPath(value: unknown, fallback: string) {
  const path = safeRedirect(value, fallback);
  return /^\/(?:(?:fr|ar|en)\/)?(?:welcome|bienvenue)(?:[/?#]|$)/.test(path) ? fallback : path;
}
