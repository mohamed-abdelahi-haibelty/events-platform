import { getTranslations } from "next-intl/server";
import { LinkPending } from "@/components/link-pending";
import { NavLink } from "@/components/shell/nav-link";

export async function AccountNavigation() {
  const t = await getTranslations("profile");
  const privacy = await getTranslations("privacy");
  return (
    <nav aria-label={t("accountNavigation")} className="flex flex-wrap gap-2 lg:hidden">
      <NavLink
        href="/profile"
        className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-card px-4 text-small font-semibold focus-visible:ring-2 aria-[current=page]:bg-primary aria-[current=page]:text-primary-foreground"
      >
        {t("profileLink")}
        <LinkPending />
      </NavLink>
      <NavLink
        href="/profile/interests"
        className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-card px-4 text-small font-semibold focus-visible:ring-2 aria-[current=page]:bg-primary aria-[current=page]:text-primary-foreground"
      >
        {t("interestsLink")}
        <LinkPending />
      </NavLink>
      <NavLink
        href="/profile/preferences"
        className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-card px-4 text-small font-semibold focus-visible:ring-2 aria-[current=page]:bg-primary aria-[current=page]:text-primary-foreground"
      >
        {t("preferencesLink")}
        <LinkPending />
      </NavLink>
      <NavLink
        href="/profile/notifications"
        className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-card px-4 text-small font-semibold focus-visible:ring-2 aria-[current=page]:bg-primary aria-[current=page]:text-primary-foreground"
      >
        {t("notificationsLink")}
        <LinkPending />
      </NavLink>
      <NavLink
        href="/profile/organizer"
        className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-card px-4 text-small font-semibold focus-visible:ring-2 aria-[current=page]:bg-primary aria-[current=page]:text-primary-foreground"
      >
        {t("organizerLink")}
        <LinkPending />
      </NavLink>
      <NavLink
        href="/profile/privacy"
        className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-card px-4 text-small font-semibold focus-visible:ring-2 aria-[current=page]:bg-primary aria-[current=page]:text-primary-foreground"
      >
        {privacy("navLink")}
        <LinkPending />
      </NavLink>
    </nav>
  );
}
