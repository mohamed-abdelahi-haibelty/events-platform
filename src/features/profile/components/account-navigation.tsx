import { getTranslations } from "next-intl/server";
import { NavLink } from "@/components/shell/nav-link";

export async function AccountNavigation() {
  const t = await getTranslations("profile");
  const privacy = await getTranslations("privacy");
  return (
    <nav aria-label={t("accountNavigation")} className="flex flex-wrap gap-2">
      <NavLink
        href="/profile"
        className="inline-flex min-h-11 items-center rounded-full bg-card px-4 text-small font-semibold focus-visible:ring-2 aria-[current=page]:bg-primary aria-[current=page]:text-primary-foreground"
      >
        {t("profileLink")}
      </NavLink>
      <NavLink
        href="/profile/interests"
        className="inline-flex min-h-11 items-center rounded-full bg-card px-4 text-small font-semibold focus-visible:ring-2 aria-[current=page]:bg-primary aria-[current=page]:text-primary-foreground"
      >
        {t("interestsLink")}
      </NavLink>
      <NavLink
        href="/profile/preferences"
        className="inline-flex min-h-11 items-center rounded-full bg-card px-4 text-small font-semibold focus-visible:ring-2 aria-[current=page]:bg-primary aria-[current=page]:text-primary-foreground"
      >
        {t("preferencesLink")}
      </NavLink>
      <NavLink
        href="/profile/notifications"
        className="inline-flex min-h-11 items-center rounded-full bg-card px-4 text-small font-semibold focus-visible:ring-2 aria-[current=page]:bg-primary aria-[current=page]:text-primary-foreground"
      >
        {t("notificationsLink")}
      </NavLink>
      <NavLink
        href="/profile/organizer"
        className="inline-flex min-h-11 items-center rounded-full bg-card px-4 text-small font-semibold focus-visible:ring-2 aria-[current=page]:bg-primary aria-[current=page]:text-primary-foreground"
      >
        {t("organizerLink")}
      </NavLink>
      <NavLink
        href="/profile/privacy"
        className="inline-flex min-h-11 items-center rounded-full bg-card px-4 text-small font-semibold focus-visible:ring-2 aria-[current=page]:bg-primary aria-[current=page]:text-primary-foreground"
      >
        {privacy("navLink")}
      </NavLink>
    </nav>
  );
}
