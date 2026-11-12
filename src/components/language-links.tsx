"use client";

import { useLocale } from "next-intl";
import { useParams } from "next/navigation";
import { type ComponentProps, Suspense } from "react";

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
};

// Plain class strings, not `cn`: the class merger and its Tailwind configuration weigh
// about 150 KB, and this component ships on every page. The classes never conflict.
const LINK_CLASSES =
  "inline-flex min-h-11 min-w-11 items-center justify-center rounded-full px-2.5 text-small font-bold transition-colors duration-180 ease-out-soft focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background focus-visible:outline-none motion-reduce:transition-none";
const CURRENT_CLASSES = "bg-accent text-accent-foreground";
const OTHER_CLASSES = "hover:bg-muted";

type LinkTarget = ComponentProps<typeof Link>["href"];

function LinkList({
  label,
  languages,
  className,
  href,
  currentLocale,
}: LanguageLinksProps & {
  href: LinkTarget;
  currentLocale: Locale;
}) {
  return (
    <nav aria-label={label} className={className}>
      <ul className="flex gap-0.5 rounded-full bg-card p-1">
        {languages.map(({ locale, short, name }) => {
          const isCurrent = locale === currentLocale;
          return (
            <li key={locale}>
              <Link
                href={href}
                locale={locale}
                lang={locale}
                aria-current={isCurrent ? "true" : undefined}
                className={`${LINK_CLASSES} ${isCurrent ? CURRENT_CLASSES : OTHER_CLASSES}`}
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

function CurrentPageLinks(props: LanguageLinksProps) {
  const currentLocale = useLocale();
  const pathname = usePathname();
  const params = useParams();
  // @ts-expect-error -- `params` belong to the current route, so they always match `pathname`.
  const href: LinkTarget = { pathname, params };
  return <LinkList {...props} href={href} currentLocale={currentLocale} />;
}

/**
 * One link per language to the current page in that language. Following a link stores
 * the choice in the locale cookie, so later visits to `/` open in that language.
 *
 * Reading the URL is request data on pages with dynamic parameters, so it happens
 * inside Suspense; until then (only in such pages' static shell) the links lead to
 * each language's home page.
 */
export function LanguageLinks(props: LanguageLinksProps) {
  const currentLocale = useLocale();
  return (
    <Suspense fallback={<LinkList {...props} href="/" currentLocale={currentLocale} />}>
      <CurrentPageLinks {...props} />
    </Suspense>
  );
}
