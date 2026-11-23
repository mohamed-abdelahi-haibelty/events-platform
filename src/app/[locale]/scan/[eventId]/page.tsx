import { ArrowLeftIcon } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getTranslations } from "next-intl/server";
import { z } from "zod";

import { buttonVariants } from "@/components/ui/button-variants";
import { CheckInView } from "@/features/checkin/components/check-in-view";
import { getCheckInScreen, normalizeCheckInQuery } from "@/features/checkin/queries";
import { AutomaticPushOffer } from "@/features/notifications/components/automatic-push-offer";
import { InstallBanner } from "@/features/install/components/install-banner";
import { Scanner } from "@/features/scan/components/scanner";
import { scannerMessages } from "@/features/scan/components/scan-messages";
import { getScanScreen } from "@/features/scan/queries";
import { getAppFormatter } from "@/lib/i18n/format";
import { loadMessages } from "@/lib/i18n/messages";
import { Link } from "@/lib/i18n/navigation";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("navigation");
  return { title: t("scan"), robots: { index: false } };
}

export default async function ScanEventPage({
  params,
  searchParams,
}: PageProps<"/[locale]/scan/[eventId]">) {
  const [{ eventId }, query, locale] = await Promise.all([params, searchParams, getLocale()]);
  const t = await getTranslations("scanner");
  const actions = await getTranslations("actions");
  if (!z.uuid().safeParse(eventId).success) notFound();
  const parsedDay = z.uuid().safeParse(query.day);
  const manual =
    query.tab === "manual"
      ? await getCheckInScreen({
          eventId,
          dayId: parsedDay.data ?? null,
          q: normalizeCheckInQuery(query.q),
          locale,
          scanner: true,
        })
      : null;
  if (query.tab === "manual" && !manual) notFound();
  const screen = manual ?? (await getScanScreen(eventId, parsedDay.data ?? null, locale));
  if (!screen) notFound();
  const { event, days, selectedDay, todayDayId, counts } = screen;
  const messages = await loadMessages(locale);
  const format = getAppFormatter({ locale, timeZone: event.timeZone });
  const day = days.findIndex((entry) => entry.id === selectedDay.id) + 1;
  const install = await getTranslations("install");
  const paramsFor = { eventId };
  const accountId = "accountId" in screen ? screen.accountId : screen.userId;
  const modeNavigation = (
    <nav aria-label={t("mode")} className="flex flex-wrap gap-2">
      <Link
        href={{ pathname: "/scan/[eventId]", params: paramsFor, query: { day: selectedDay.id } }}
        aria-current={manual ? undefined : "page"}
        className={buttonVariants({ variant: manual ? "secondary" : "default", size: "md" })}
      >
        {t("cameraTab")}
      </Link>
      <Link
        href={{
          pathname: "/scan/[eventId]",
          params: paramsFor,
          query: { day: selectedDay.id, tab: "manual" },
        }}
        aria-current={manual ? "page" : undefined}
        className={buttonVariants({ variant: manual ? "default" : "secondary", size: "md" })}
      >
        {t("manualTab")}
      </Link>
    </nav>
  );

  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-3">
      <Link
        href="/scan"
        aria-label={actions("back")}
        className={buttonVariants({ variant: "icon" })}
      >
        <ArrowLeftIcon aria-hidden className="rtl:-scale-x-100" />
      </Link>
      <div>
        <h1 className="font-display text-h1">
          <bdi>{event.title}</bdi>
        </h1>
        <p className="text-small text-muted-foreground">
          {t("day", { day: format.number(day), total: format.number(days.length) })}
          {selectedDay.id === todayDayId && <> · {t("dayToday")}</>}
        </p>
      </div>
      {days.length > 1 && (
        <nav aria-label={t("dayChoice")} className="flex gap-2 overflow-x-auto pb-1">
          {days.map((entry, index) => (
            <Link
              key={entry.id}
              href={{ pathname: "/scan/[eventId]", params: paramsFor, query: { day: entry.id } }}
              aria-current={entry.id === selectedDay.id ? "page" : undefined}
              className={buttonVariants({
                variant: entry.id === selectedDay.id ? "default" : "secondary",
                size: "md",
              })}
            >
              {t("day", { day: format.number(index + 1), total: format.number(days.length) })}
            </Link>
          ))}
        </nav>
      )}
      {"scanAgent" in screen && screen.scanAgent ? (
        <AutomaticPushOffer source="scan_invitation" milestoneId={eventId} />
      ) : null}
      <NextIntlClientProvider messages={scannerMessages(messages)}>
        <Scanner
          key={`${selectedDay.id}/${manual ? "manual" : "camera"}`}
          eventId={eventId}
          accountId={accountId}
          dayId={selectedDay.id}
          timeZone={event.timeZone}
          initialCounts={counts}
          navigation={modeNavigation}
          startInManual={!!manual}
          beforeScan={
            <InstallBanner
              trigger="scanner"
              description={install("scanner")}
              install={install("action")}
              dismiss={install("dismiss")}
            />
          }
          manualContent={manual ? <CheckInView embedded screen={manual} locale={locale} /> : null}
        />
      </NextIntlClientProvider>
    </div>
  );
}
