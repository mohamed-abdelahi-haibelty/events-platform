import { UserIcon } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { LanguageSwitcher } from "@/components/language-switcher";
import { Logo } from "@/components/logo";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/lib/i18n/navigation";
import { cn } from "@/lib/utils";

import { NavLink } from "./nav-link";

const NAV_PILL_CLASSES =
  "inline-flex min-h-11 items-center rounded-full px-4 text-sm font-semibold transition-colors duration-180 ease-out-soft hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none aria-[current=page]:bg-primary aria-[current=page]:text-primary-foreground motion-reduce:transition-none";

/**
 * Header of the participant-facing areas. Mobile: the logo with the wordmark and an
 * account button (the bottom bar carries the navigation). Desktop (`lg`): the top bar
 * with the navigation pills, the language switcher and the account button.
 */
export async function SiteHeader() {
  const t = await getTranslations("navigation");
  const tCommon = await getTranslations("common");

  return (
    <header className="mx-auto flex w-full max-w-content items-center justify-between gap-3 px-4 pt-3.5 pb-2.5 lg:py-4">
      <Link
        href="/"
        className="rounded-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background focus-visible:outline-none"
      >
        <Logo withWordmark label={tCommon("appName")} />
      </Link>

      <nav aria-label={t("mainLabel")} className="hidden lg:block">
        <ul className="flex gap-1 rounded-full bg-card p-1">
          <li>
            <NavLink href="/events" className={NAV_PILL_CLASSES}>
              {t("events")}
            </NavLink>
          </li>
        </ul>
      </nav>

      <div className="flex items-center gap-2">
        <LanguageSwitcher className="hidden lg:block" />
        <Link
          href="/profile"
          aria-label={t("account")}
          className={cn(buttonVariants({ variant: "icon" }), "lg:hidden")}
        >
          <UserIcon aria-hidden />
        </Link>
        <Link
          href="/profile"
          className={cn(buttonVariants({ size: "md" }), "hidden lg:inline-flex")}
        >
          <UserIcon aria-hidden />
          {t("account")}
        </Link>
      </div>
    </header>
  );
}
