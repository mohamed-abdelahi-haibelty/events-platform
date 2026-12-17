import { DirectionProvider } from "@base-ui/react/direction-provider";
import type { Metadata, Viewport } from "next";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getMessages, getTranslations } from "next-intl/server";

import { LazyAnalytics } from "@/components/observability/lazy-analytics";
import { PwaRuntime } from "@/components/pwa/pwa-runtime";
import { LazyToaster } from "@/components/shell/lazy-toaster";
import { OfflineBanner } from "@/components/shell/offline-banner";
import { SkipLink } from "@/components/shell/skip-link";
import { InstallRuntime } from "@/features/install/components/install-runtime";
import { getInstallGuideLabels } from "@/features/install/lib/labels";
import { PWA } from "@/lib/config";
import { arabic } from "@/lib/fonts/arabic";
import { latinFontVariables } from "@/lib/fonts/latin";
import { getDirection } from "@/lib/i18n/direction";
import { getPathname } from "@/lib/i18n/navigation";
import { routing } from "@/lib/i18n/routing";
import { cn } from "@/lib/utils";

import "../globals.css";

/** Prerender every locale; the locale is a root parameter, so pages stay static. */
export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("common");
  return {
    title: { default: t("appName"), template: `%s · ${t("appName")}` },
    // iOS reads the home-screen name and status bar from these tags, not the manifest;
    // the touch icon is `src/app/apple-icon.png`.
    appleWebApp: { capable: true, title: t("appName"), statusBarStyle: "default" },
  };
}

export const viewport: Viewport = { themeColor: PWA.themeColor };

export default async function LocaleLayout({ children }: LayoutProps<"/[locale]">) {
  // Validates the root parameter: an unknown locale is a 404.
  const locale = await getLocale();
  const direction = getDirection(locale);
  const messages = await getMessages();
  const t = await getTranslations("offline");
  const tNavigation = await getTranslations("navigation");
  const tPwa = await getTranslations("pwa");
  const tInstall = await getTranslations("install");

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
        {/* Client components receive translated text as props: the catalogue is not
            sent to the browser. The provider supplies the locale to navigation, and
            the few strings of the error boundaries, which receive no props. */}
        <NextIntlClientProvider messages={{ boundary: messages.boundary }}>
          <DirectionProvider direction={direction}>
            <OfflineBanner title={t("title")} message={t("message")} />
            {children}
            <LazyToaster containerAriaLabel={tNavigation("notifications")} />
            <LazyAnalytics />
            <InstallRuntime
              celebration={tInstall("celebration")}
              offlineTip={tInstall("offlineTip")}
              guide={await getInstallGuideLabels()}
              guideHref={getPathname({ locale, href: "/install" })}
            />
            <PwaRuntime
              labels={{
                updateReady: tPwa("update.ready"),
                refresh: tPwa("update.refresh"),
                updateWaiting: tPwa("update.waiting"),
                stale: tPwa("stale"),
              }}
            />
          </DirectionProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
