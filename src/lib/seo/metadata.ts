import type { Metadata } from "next";
import {
  APP_NAME,
  DEFAULT_LOCALE,
  DEFAULT_OG_IMAGE_PATH,
  LOCALES,
  type Locale,
} from "@/lib/config";
import { getPathname } from "@/lib/i18n/navigation";

export type SeoPath = Parameters<typeof getPathname>[0]["href"];

export function absoluteUrl(path: string): string {
  return new URL(path, process.env.NEXT_PUBLIC_APP_URL).toString();
}

export function languageAlternates(path: SeoPath): Record<Locale | "x-default", string> {
  const localized = Object.fromEntries(
    LOCALES.map((locale) => [locale, absoluteUrl(getPathname({ locale, href: path }))]),
  ) as Record<Locale, string>;
  return { ...localized, "x-default": localized[DEFAULT_LOCALE] };
}

export function buildMetadata({
  title,
  description,
  path,
  locale,
  image,
  noindex = false,
}: {
  title: string;
  description: string;
  path: SeoPath;
  locale: Locale;
  image?: string;
  noindex?: boolean;
}): Metadata {
  const languages = languageAlternates(path);
  const url = languages[locale];
  const images = [
    { url: image ?? absoluteUrl(DEFAULT_OG_IMAGE_PATH), width: 1200, height: 630, alt: title },
  ];
  return {
    title: Array.from(title)
      .slice(0, 60 - APP_NAME.length - 3)
      .join(""),
    description: description.slice(0, 155),
    metadataBase: new URL(absoluteUrl("/")),
    alternates: { canonical: url, languages },
    robots: { index: !noindex, follow: true },
    openGraph: {
      type: "website",
      title,
      description: description.slice(0, 155),
      url,
      siteName: APP_NAME,
      locale,
      alternateLocale: LOCALES.filter((value) => value !== locale),
      images,
    },
    twitter: { card: "summary_large_image", title, description: description.slice(0, 155), images },
  };
}
