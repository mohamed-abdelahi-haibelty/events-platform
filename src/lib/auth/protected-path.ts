import { LOCALES, type Locale } from "@/lib/config";
import { routing } from "@/lib/i18n/routing";

const REGISTRATION = "/events/[slug]/register";

/** The registration page's address patterns of a locale: localized and internal. */
function registrationPatterns(locale: Locale) {
  return [routing.pathnames[REGISTRATION][locale], REGISTRATION].map(
    (pattern) => new RegExp(`^${pattern.replace("[slug]", "[^/]+")}$`),
  );
}

/**
 * Whether a path (with an optional query) is an event's registration page. Signing in
 * from there skips onboarding: the page completes the profile itself.
 */
export function isRegistrationPath(value: string) {
  const [pathname = ""] = value.split(/[?#]/);
  const segments = pathname.split("/").filter(Boolean);
  const locale = LOCALES.find((code) => code === segments[0]);
  if (!locale) return false;
  const path = `/${segments.slice(1).join("/")}`;
  return registrationPatterns(locale).some((pattern) => pattern.test(path));
}

/** Locale-aware presence check only; real authorization remains on the server. */
export function protectedPath(pathname: string) {
  const segments = pathname.split("/").filter(Boolean);
  const locale = LOCALES.find((value) => value === segments[0]);
  if (!locale) return null;
  const path = `/${segments.slice(1).join("/")}`;
  if (registrationPatterns(locale).some((pattern) => pattern.test(path))) return locale;
  const sections = [
    "/profile",
    "/registrations",
    "/notifications",
    "/welcome",
    "/become-organizer",
    "/claim",
    "/organizer",
    "/admin",
    "/scan",
  ] as const;
  const protectedSection = sections.some((section) => {
    const translated = routing.pathnames[section];
    const local = typeof translated === "string" ? translated : translated[locale];
    return (
      path === local ||
      path.startsWith(`${local}/`) ||
      path === section ||
      path.startsWith(`${section}/`)
    );
  });
  return protectedSection ? locale : null;
}
