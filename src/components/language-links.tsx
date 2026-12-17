"use client";

import { useLocale } from "next-intl";
import { useParams } from "next/navigation";

import type { Locale } from "@/lib/config";
import { Link, usePathname } from "@/lib/i18n/navigation";

export type LanguageOption = {
  locale: Locale;
  /** Visible label: "FR", "ع", "EN". */
  short: string;
  /** Name in the language itself, announced by screen readers: "Français", "العربية". */
  name: string;
};

type LanguageLinksProps = {
  label: string;
  languages: readonly LanguageOption[];
  className?: string;
  /** `ink` sits on the dark brand panel: a translucent track and light links. */
  tone?: "card" | "ink";
};

// Plain class strings, not `cn`: the class merger and its Tailwind configuration weigh
// about 150 KB, and this component ships on every page. The classes never conflict.
const LINK_CLASSES =
  "inline-flex min-h-11 min-w-11 items-center justify-center rounded-full px-2.5 text-small lg:min-w-14 font-bold transition-colors duration-180 ease-out-soft focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background focus-visible:outline-none motion-reduce:transition-none";
const CURRENT_CLASSES = "bg-accent text-accent-foreground";
const TONES = {
  card: { track: "bg-card", other: "hover:bg-muted" },
  ink: {
    track: "bg-primary-foreground/10",
    other: "text-primary-foreground hover:bg-primary-foreground/15",
  },
} as const;

/**
 * One link per language to the current page in that language. Following a link stores
 * the choice in the locale cookie, so later visits to `/` open in that language.
 */
export function LanguageLinks({ label, languages, className, tone = "card" }: LanguageLinksProps) {
  const currentLocale = useLocale();
  const pathname = usePathname();
  const params = useParams();

  return (
    <nav aria-label={label} className={className}>
      <ul className={`flex gap-0.5 rounded-full p-1 ${TONES[tone].track}`}>
        {languages.map(({ locale, short, name }) => {
          const isCurrent = locale === currentLocale;
          return (
            <li key={locale}>
              <Link
                // @ts-expect-error -- `params` belong to the current route, so they always match `pathname`.
                href={{ pathname, params }}
                locale={locale}
                lang={locale}
                aria-current={isCurrent ? "true" : undefined}
                className={`${LINK_CLASSES} ${isCurrent ? CURRENT_CLASSES : TONES[tone].other}`}
              >
                <span aria-hidden>{short}</span>
                <span className="sr-only">{name}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
