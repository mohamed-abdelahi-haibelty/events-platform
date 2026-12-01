import { getTranslations } from "next-intl/server";
import { NavLink } from "@/components/shell/nav-link";

export async function AccountNavigation() {
  const t = await getTranslations("profile");
  const privacy = await getTranslations("privacy");
  return (
    <nav aria-label={t("accountNavigation")} className="flex flex-wrap gap-2">
      <NavLink
        pendingHint
        href="/profile"
        className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-card px-4 text-small font-semibold focus-visible:ring-2 aria-[current=page]:bg-primary aria-[current=page]:text-primary-foreground"
      >
        {t("profileLink")}
      </NavLink>
      <NavLink
        pendingHint
        href="/profile/interests"
        className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-card px-4 text-small font-semibold focus-visible:ring-2 aria-[current=page]:bg-primary aria-[current=page]:text-primary-foreground"
      >
        {t("interestsLink")}
      </NavLink>
      <NavLink
        pendingHint
        href="/profile/preferences"
        className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-card px-4 text-small font-semibold focus-visible:ring-2 aria-[current=page]:bg-primary aria-[current=page]:text-primary-foreground"
      >
        {t("preferencesLink")}
      </NavLink>
      <NavLink
        pendingHint
        href="/profile/notifications"
        className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-card px-4 text-small font-semibold focus-visible:ring-2 aria-[current=page]:bg-primary aria-[current=page]:text-primary-foreground"
      >
        {t("notificationsLink")}
      </NavLink>
      <NavLink
        pendingHint
        href="/profile/organizer"
        className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-card px-4 text-small font-semibold focus-visible:ring-2 aria-[current=page]:bg-primary aria-[current=page]:text-primary-foreground"
      >
        {t("organizerLink")}
      </NavLink>
      <NavLink
        pendingHint
        href="/profile/privacy"
        className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-card px-4 text-small font-semibold focus-visible:ring-2 aria-[current=page]:bg-primary aria-[current=page]:text-primary-foreground"
      >
        {privacy("navLink")}
      </NavLink>
    </nav>
  );
}
