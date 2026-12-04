import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { HistoryIcon, QrCodeIcon, ScanLineIcon, WifiOffIcon } from "lucide-react";

import { Logo } from "@/components/logo";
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
  const status = await getTranslations("offline");
  const actions = (
    <>
      {/* An empty href reloads the address the worker answered with this page. */}
      <a
        href=""
        className={buttonVariants({
          size: "md",
          className: "lg:font-sans lg:text-sm lg:font-bold",
        })}
      >
        {t("retry")}
      </a>
      <Link
        href="/"
        className={buttonVariants({ variant: "secondary", size: "md", className: "lg:bg-muted" })}
      >
        {t("home")}
      </Link>
    </>
  );
  const works = [
    { icon: HistoryIcon, text: t("visited") },
    { icon: QrCodeIcon, text: t("cards") },
    { icon: ScanLineIcon, text: t("scanner") },
  ];
  return (
    // From `lg`: the message tile beside the mascot tile, then what works offline.
    <div className="flex flex-col gap-2.5 lg:grid lg:grid-cols-12 lg:gap-4">
      <Card
        tone="primary"
        className="gap-3 p-5 lg:col-span-7 lg:justify-center lg:gap-4 lg:bg-card lg:p-10 lg:text-foreground"
      >
        <WifiOffIcon aria-hidden className="size-7 lg:hidden" />
        <p className="hidden items-center gap-1.5 self-start rounded-full bg-warning px-3 py-1.5 text-small font-bold text-warning-foreground lg:inline-flex">
          <WifiOffIcon aria-hidden className="size-4" />
          {status("title")}
        </p>
        <h1 className="font-display text-h1 lg:text-hero">{t("title")}</h1>
        <p className="text-sm text-on-primary-muted lg:text-lead lg:font-normal lg:text-muted-foreground">
          {t("lead")}
        </p>
        <div className="hidden gap-2.5 lg:flex">{actions}</div>
      </Card>
      <div
        aria-hidden="true"
        className="hidden items-center justify-center rounded-lg bg-brand-lime lg:col-span-5 lg:flex"
      >
        <Logo size={210} />
      </div>
      <Card className="gap-4 lg:col-span-12 lg:p-6">
        <ul className="flex flex-col gap-4">
          {works.map(({ icon: Icon, text }) => (
            <li key={text} className="flex items-start gap-3 text-body">
              <Icon aria-hidden className="mt-0.5 size-5 shrink-0" />
              <span>{text}</span>
            </li>
          ))}
        </ul>
        <div className="flex flex-col gap-2.5 sm:flex-row lg:hidden">{actions}</div>
      </Card>
    </div>
  );
}
