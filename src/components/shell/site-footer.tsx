import { getTranslations } from "next-intl/server";

import { LanguageSwitcher } from "@/components/language-switcher";
import { Link } from "@/lib/i18n/navigation";

const FOOTER_LINK_CLASSES =
  "inline-flex min-h-11 items-center rounded-sm text-small font-semibold text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none";

/**
 * Footer of the public pages: the information pages and, on mobile (where the top bar
 * has no room for it), the language switcher. Its bottom padding clears the bottom bar.
 */
export async function SiteFooter() {
  const t = await getTranslations("navigation");

  return (
    <footer className="mx-auto flex w-full max-w-content flex-col gap-2 px-4 pt-6 pb-25 lg:flex-row lg:items-center lg:justify-between lg:pb-8">
      <nav aria-label={t("footerLabel")}>
        <ul className="flex flex-wrap gap-x-5">
          <li>
            <Link href="/about" className={FOOTER_LINK_CLASSES}>
              {t("about")}
            </Link>
          </li>
          <li>
            <Link href="/contact" className={FOOTER_LINK_CLASSES}>
              {t("contact")}
            </Link>
          </li>
          <li>
            <Link href="/privacy" className={FOOTER_LINK_CLASSES}>
              {t("privacy")}
            </Link>
          </li>
          <li>
            <Link href="/terms" className={FOOTER_LINK_CLASSES}>
              {t("terms")}
            </Link>
          </li>
        </ul>
      </nav>
      <LanguageSwitcher className="self-start lg:hidden" />
    </footer>
  );
}
