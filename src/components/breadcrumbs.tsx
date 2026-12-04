import { ChevronRightIcon } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Link, type Href } from "@/lib/i18n/navigation";
import type { Locale } from "@/lib/config";
import { absoluteUrl } from "@/lib/seo/metadata";
import { buildBreadcrumbs } from "@/lib/seo/structured-data";
import { JsonLd } from "./json-ld";
import { LinkPending } from "./link-pending";
import { getPathname } from "@/lib/i18n/navigation";

export async function Breadcrumbs({
  items,
  locale,
}: {
  items: readonly { name: string; href: Href; url: string }[];
  locale: Locale;
}) {
  const t = await getTranslations("seo");
  return (
    <>
      <JsonLd
        data={buildBreadcrumbs(items.map(({ name, url }) => ({ name, url: absoluteUrl(url) })))}
      />
      {/* From lg the 44 px target overlaps the gaps around it (16 px in its pages), so
          the trail sits as close to the top bar and the first tile as the design draws. */}
      <nav
        aria-label={t("breadcrumbs")}
        className="mb-3 text-small text-muted-foreground lg:-mt-3.25 lg:-mb-3.5"
      >
        <ol className="flex flex-wrap items-center gap-2 lg:gap-x-3">
          {items.map((item, index) => (
            <li key={item.url} className="flex items-center gap-2 lg:gap-3">
              {index > 0 ? (
                <>
                  <span aria-hidden className="lg:hidden">
                    /
                  </span>
                  <ChevronRightIcon
                    aria-hidden
                    className="hidden size-3.5 lg:block rtl:-scale-x-100"
                  />
                </>
              ) : null}
              {index === items.length - 1 ? (
                <span aria-current="page" className="lg:font-semibold lg:text-foreground">
                  {item.name}
                </span>
              ) : (
                <Link
                  locale={locale}
                  href={item.href}
                  className="inline-flex min-h-11 items-center gap-1.5 underline underline-offset-4 lg:font-semibold"
                >
                  {item.name}
                  <LinkPending />
                </Link>
              )}
            </li>
          ))}
        </ol>
      </nav>
    </>
  );
}

export function breadcrumbItem(
  name: string,
  href: Parameters<typeof getPathname>[0]["href"],
  locale: Locale,
) {
  return { name, href, url: getPathname({ locale, href }) };
}
