import { DirectionProvider } from "@base-ui/react/direction-provider";
import type { Metadata } from "next";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getTranslations } from "next-intl/server";

import { SkipLink } from "@/components/shell/skip-link";
import { arabic } from "@/lib/fonts/arabic";
import { latinFontVariables } from "@/lib/fonts/latin";
import { getDirection } from "@/lib/i18n/direction";
import { routing } from "@/lib/i18n/routing";
import { cn } from "@/lib/utils";

import "../globals.css";

/** Prerender every locale; the locale is a root parameter, so pages stay static. */
export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("common");
  return { title: { default: t("appName"), template: `%s · ${t("appName")}` } };
}

export default async function LocaleLayout({ children }: LayoutProps<"/[locale]">) {
  // Validates the root parameter: an unknown locale is a 404.
  const locale = await getLocale();
  const direction = getDirection(locale);

  return (
    <html
      lang={locale}
      dir={direction}
      // The Arabic font variable exists only on Arabic pages, so French and English
      // pages never download Thmanyah.
      className={cn(latinFontVariables, locale === "ar" && arabic.variable, "h-full antialiased")}
    >
      <body className="flex min-h-full flex-col">
        <SkipLink />
        {/* Client components receive translated text as props: no catalogue is sent
            to the browser. The provider only supplies the locale to navigation. */}
        <NextIntlClientProvider messages={null}>
          <DirectionProvider direction={direction}>{children}</DirectionProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
