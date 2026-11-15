import { LOCALES } from "@/lib/config";
import { routing } from "@/lib/i18n/routing";

/** Locale-aware presence check only; real authorization remains on the server. */
export function protectedPath(pathname: string) {
  const segments = pathname.split("/").filter(Boolean);
  const locale = LOCALES.find((value) => value === segments[0]);
  if (!locale) return null;
  const path = `/${segments.slice(1).join("/")}`;
  const sections = [
    "/profile",
    "/registrations",
    "/welcome",
    "/become-organizer",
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
