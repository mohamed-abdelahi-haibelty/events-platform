import { ImageIcon } from "lucide-react";
import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { connection } from "next/server";

import { FormMessagesProvider } from "@/components/forms/form-messages-provider";
import { CloudImage } from "@/components/media/cloud-image";
import { buttonVariants } from "@/components/ui/button-variants";
import { OptionRequestButton } from "@/features/options/components/option-request-button";
import { OptionStagePill } from "@/features/options/components/option-stage-pill";
import { getRequestLabels, getStageLabels } from "@/features/options/components/options-view";
import { PAID_OPTIONS, type OptionStage, type PaidOption } from "@/features/options/lib/status";
import { listOptionOverview, type OptionOverviewEvent } from "@/features/options/queries";
import { getOrganizerForUser } from "@/features/organizers/queries";
import type { Locale } from "@/lib/config";
import { getAppFormatter } from "@/lib/i18n/format";
import { Link } from "@/lib/i18n/navigation";
import { cn } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("myOptions");
  return { title: t("title"), robots: { index: false } };
}

/**
 * Every event of the organizer with where each paid option stands (available, the agency
 * calls back, active), so it is clear that options are bought per event and which
 * events have them. Upcoming events offer the one-tap request right here.
 */
export default async function MyOptionsPage() {
  const organizer = await getOrganizerForUser();
  if (organizer?.status !== "approved") return null;
  await connection();
  const locale = (await getLocale()) as Locale;
  const t = await getTranslations("myOptions");
  const { upcoming, past, phone } = await listOptionOverview(organizer.id, locale);
  const stages = await getStageLabels();
  const names: Record<PaidOption, string> = {
    qr_scan: t("names.qrScan"),
    custom_card: t("names.customCard"),
  };
  const request = await getRequestLabels();
  const requestLabels: Record<PaidOption, typeof request> = {
    qr_scan: { ...request, cta: t("requestQr") },
    custom_card: { ...request, cta: t("requestCard") },
  };
  const row = (event: OptionOverviewEvent, offer: boolean) => (
    <EventRow
      key={event.id}
      event={event}
      locale={locale}
      names={names}
      stages={stages}
      registered={t("registered", { count: event.registeredCount })}
      offer={
        offer &&
        (event.status === "published" || event.status === "submitted" || event.status === "draft")
      }
      phoneKnown={phone !== null}
      requestLabels={requestLabels}
    />
  );

  return (
    <div className="flex flex-col gap-5">
      <header className="flex max-w-3xl flex-col gap-1.5">
        <h1 className="font-display text-h1">{t("title")}</h1>
        <p className="text-sm text-pretty text-muted-foreground lg:text-body">{t("lead")}</p>
      </header>
      {upcoming.length === 0 && past.length === 0 ? (
        <div className="flex flex-col items-start gap-3 rounded-lg bg-card p-5">
          <p className="text-sm font-semibold">{t("empty")}</p>
          <Link href="/organizer/events/new" className={buttonVariants({ size: "md" })}>
            {t("create")}
          </Link>
        </div>
      ) : null}
      <FormMessagesProvider>
        {upcoming.length > 0 ? (
          <section aria-labelledby="upcoming" className="flex flex-col gap-2.5">
            <h2 id="upcoming" className="font-display text-h2">
              {t("upcoming")}
            </h2>
            <ul className="flex flex-col gap-2.5">{upcoming.map((event) => row(event, true))}</ul>
          </section>
        ) : null}
      </FormMessagesProvider>
      {past.length > 0 ? (
        <details className="rounded-lg bg-card">
          <summary className="flex min-h-12 cursor-pointer items-center px-4 text-sm font-bold focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
            {t("past", { count: past.length })}
          </summary>
          <ul className="flex flex-col gap-2 px-2 pb-2">
            {past.map((event) => row(event, false))}
          </ul>
        </details>
      ) : null}
    </div>
  );
}

function EventRow({
  event,
  locale,
  names,
  stages,
  registered,
  offer,
  phoneKnown,
  requestLabels,
}: {
  event: OptionOverviewEvent;
  locale: Locale;
  names: Record<PaidOption, string>;
  stages: Record<OptionStage, string>;
  registered: string;
  offer: boolean;
  phoneKnown: boolean;
  requestLabels: Record<PaidOption, Awaited<ReturnType<typeof getRequestLabels>>>;
}) {
  const format = getAppFormatter({ locale, timeZone: event.timezone });
  const thumb = "h-14 w-20 shrink-0 overflow-hidden rounded-sm";
  const offers = offer ? PAID_OPTIONS.filter((option) => event.stages[option] === "available") : [];
  return (
    <li
      data-testid="option-event"
      className="flex flex-col gap-3 rounded-lg bg-card p-3 lg:flex-row lg:items-center lg:gap-4 lg:p-4"
    >
      <Link
        href={{ pathname: "/organizer/events/[id]/options", params: { id: event.id } }}
        className="flex min-w-0 flex-1 items-center gap-3 rounded-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      >
        {event.coverPublicId ? (
          <CloudImage
            family="cover"
            publicId={event.coverPublicId}
            alt=""
            sizes="80px"
            className={thumb}
          />
        ) : (
          <span
            aria-hidden
            className={cn(thumb, "flex items-center justify-center bg-muted text-muted-foreground")}
          >
            <ImageIcon className="size-5" />
          </span>
        )}
        <span className="flex min-w-0 flex-col gap-0.5">
          <b dir="auto" className="line-clamp-2 font-display font-extrabold">
            {event.title}
          </b>
          <span className="text-xs text-muted-foreground tabular-nums">
            {format.dateTime(event.startsAt, "eventCardDate")} · {registered}
          </span>
        </span>
      </Link>
      <ul className="flex flex-wrap gap-2 lg:w-[22rem] lg:shrink-0">
        {PAID_OPTIONS.map((option) => (
          <li key={option} className="flex items-center gap-1.5 text-xs font-semibold">
            <span>{names[option]}</span>
            <OptionStagePill stage={event.stages[option]} label={stages[event.stages[option]]} />
          </li>
        ))}
      </ul>
      {offers.length > 0 ? (
        <div className="flex flex-wrap gap-2 lg:w-56 lg:shrink-0 lg:justify-end">
          {offers.map((option) => (
            <OptionRequestButton
              key={option}
              eventId={event.id}
              options={[option]}
              phoneKnown={phoneKnown}
              labels={requestLabels[option]}
              className="w-full lg:w-auto"
              testId={`request-${option}`}
            />
          ))}
        </div>
      ) : null}
    </li>
  );
}
