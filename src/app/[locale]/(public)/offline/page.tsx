import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { HistoryIcon, QrCodeIcon, ScanLineIcon, WifiOffIcon } from "lucide-react";

import { Card } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button-variants";
import { Link } from "@/lib/i18n/navigation";
import { buildMetadata } from "@/lib/seo/metadata";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("pwa.offline");
  return buildMetadata({
    title: t("title"),
    description: t("lead"),
    path: "/offline",
    locale: await getLocale(),
    noindex: true,
  });
}

/**
 * Precached by the service worker and shown, at the address the visitor asked for,
 * when a page is unavailable offline. It works without JavaScript: "Try again" is a
 * plain link to the current address, which the worker retries on the network.
 */
export default async function OfflinePage() {
  const t = await getTranslations("pwa.offline");
  const works = [
    { icon: HistoryIcon, text: t("visited") },
    { icon: QrCodeIcon, text: t("cards") },
    { icon: ScanLineIcon, text: t("scanner") },
  ];
  return (
    <div className="flex flex-col gap-2.5 lg:mx-auto lg:w-full lg:max-w-2xl lg:gap-4">
      <Card tone="primary" className="gap-3 p-5 lg:p-8">
        <WifiOffIcon aria-hidden className="size-7" />
        <h1 className="font-display text-h1">{t("title")}</h1>
        <p className="text-sm text-on-primary-muted lg:text-base">{t("lead")}</p>
      </Card>
      <Card className="gap-4 lg:p-6">
        <ul className="flex flex-col gap-4">
          {works.map(({ icon: Icon, text }) => (
            <li key={text} className="flex items-start gap-3 text-body">
              <Icon aria-hidden className="mt-0.5 size-5 shrink-0" />
              <span>{text}</span>
            </li>
          ))}
        </ul>
        <div className="flex flex-col gap-2.5 sm:flex-row">
          {/* An empty href reloads the address the worker answered with this page. */}
          <a href="" className={buttonVariants({ size: "md" })}>
            {t("retry")}
          </a>
          <Link href="/" className={buttonVariants({ variant: "secondary", size: "md" })}>
            {t("home")}
          </Link>
        </div>
      </Card>
    </div>
  );
}
