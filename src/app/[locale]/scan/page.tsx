import { ArrowLeftIcon, ScanLineIcon } from "lucide-react";
import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";

import { EmptyState } from "@/components/empty-state";
import { buttonVariants } from "@/components/ui/button-variants";
import { PageHeader } from "@/components/page-header";
import { InstallBanner } from "@/features/install/components/install-banner";
import { listScanEvents } from "@/features/scan/queries";
import { getAppFormatter } from "@/lib/i18n/format";
import { getPathname } from "@/lib/i18n/navigation";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("navigation");
  return { title: t("scan"), robots: { index: false } };
}

export default async function ScanPage() {
  const locale = await getLocale();
  const t = await getTranslations("navigation");
  const scan = await getTranslations("scanner");
  const actions = await getTranslations("actions");
  const install = await getTranslations("install");
  const events = await listScanEvents(locale);
  return (
    <div className="flex flex-col gap-4">
      <a
        href={getPathname({ locale, href: "/profile" })}
        aria-label={actions("back")}
        className={buttonVariants({ variant: "icon" })}
      >
        <ArrowLeftIcon aria-hidden className="rtl:-scale-x-100" />
      </a>
      <PageHeader title={t("scan")} />
      {events.length > 0 ? (
        <InstallBanner
          trigger="scanner"
          description={install("scanner")}
          install={install("action")}
          dismiss={install("dismiss")}
        />
      ) : null}
      {events.length === 0 ? (
        <EmptyState message={scan("noEvents")} />
      ) : (
        <ul className="flex flex-col gap-2.5">
          {events.map((event) => (
            <li key={event.id}>
              <a
                href={getPathname({
                  locale,
                  href: { pathname: "/scan/[eventId]", params: { eventId: event.id } },
                })}
                className="flex min-h-16 items-center gap-3 rounded-lg bg-brand-lime p-4 text-foreground"
              >
                <div className="min-w-0 flex-1">
                  <p className="font-display text-h3">
                    <bdi>{event.title}</bdi>
                  </p>
                  <p className="text-small">
                    {getAppFormatter({ locale, timeZone: event.timeZone }).dateTime(
                      event.startsAt,
                      "cardDate",
                    )}
                  </p>
                </div>
                <ScanLineIcon aria-hidden className="size-6 shrink-0" />
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
