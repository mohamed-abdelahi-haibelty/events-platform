import { CheckIcon, ClockIcon, PaletteIcon, QrCodeIcon } from "lucide-react";
import { getTranslations } from "next-intl/server";

import type { Locale } from "@/lib/config";
import { Link } from "@/lib/i18n/navigation";
import { cn } from "@/lib/utils";

import { pickOffer, type OfferContext } from "../lib/offer";
import type { PaidOption } from "../lib/status";
import { getOptionOffer, type OptionOfferData } from "../queries";
import { OfferAfterShare } from "./offer-after-share";
import { getRequestLabels } from "./options-view";
import { OptionRequestButton } from "./option-request-button";

/** How much room a screen gives the offer. */
const VARIANTS = {
  overview: "feature",
  draft: "feature",
  dashboard: "feature",
  registrants: "compact",
  checkin: "compact",
  report: "inline",
} as const satisfies Record<OfferContext, "feature" | "compact" | "inline">;

/**
 * A paid option offered where it helps, without the organizer going to look for it: on
 * the event's overview, its draft, the events list, the registrants, the check-in screen
 * and the report. One tap asks for it (the agency calls back); while it is being handled
 * the event's own pages say so; once it works, nothing is shown. Only the organizer's
 * owner sees it, and only while the event can still use the option.
 */
export async function OptionOffer({
  eventId,
  locale,
  context,
  className,
}: {
  eventId: string;
  locale: Locale;
  context: OfferContext;
  className?: string;
}) {
  const data = await getOptionOffer(eventId, locale);
  if (!data) return null;
  const offer = pickOffer(context, data.stages, data.open);
  if (!offer) return null;
  const t = await getTranslations("optionOffer");
  const details = {
    pathname: "/organizer/events/[id]/options" as const,
    params: { id: eventId },
  };
  const marks = {
    "data-testid": "option-offer",
    "data-context": context,
    "data-option": offer.option,
    "data-stage": offer.stage,
  };

  if (offer.stage === "pending")
    return (
      <p
        {...marks}
        role="status"
        className={cn(
          "flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md bg-warning px-4 py-3 text-small font-semibold text-warning-foreground",
          className,
        )}
      >
        <ClockIcon aria-hidden className="size-4.5 shrink-0" />
        <span className="min-w-0 flex-1">
          {offer.option === "qr_scan" ? t("pending.qr_scan") : t("pending.custom_card")}
        </span>
        <Link href={details} className="underline underline-offset-4">
          {t("details")}
        </Link>
      </p>
    );

  const button = await requestButton(data, offer.option, VARIANTS[context]);
  if (VARIANTS[context] === "inline") return <div {...marks}>{button}</div>;

  const qr = offer.option === "qr_scan";
  const { title, body } = await offerCopy(data, context, offer.option);
  const Icon = qr ? QrCodeIcon : PaletteIcon;

  if (VARIANTS[context] === "compact")
    return (
      <section
        {...marks}
        aria-label={title}
        className={cn(
          "flex flex-col gap-3 rounded-lg bg-card p-4 sm:flex-row sm:items-center sm:gap-4 lg:p-5",
          className,
        )}
      >
        <span
          aria-hidden
          className="flex size-11 shrink-0 items-center justify-center rounded-full bg-brand-lime"
        >
          <Icon className="size-5.5" />
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <p className="font-display text-h3 font-extrabold text-balance">{title}</p>
          <p className="text-small text-pretty text-muted-foreground">{body}</p>
        </div>
        <div className="flex shrink-0 flex-col gap-1.5 sm:items-end">
          {button}
          <Link
            href={details}
            className="text-small font-semibold underline underline-offset-4 sm:text-end"
          >
            {t("details")}
          </Link>
        </div>
      </section>
    );

  const to = await getTranslations("options");
  const points = qr
    ? [to("qr.card"), to("qr.scan"), to("qr.report")]
    : [to("custom.colours"), to("custom.design"), to("custom.preview")];
  return (
    <section
      {...marks}
      aria-labelledby={`option-offer-${context}`}
      className={cn(
        "grid gap-4 rounded-lg bg-brand-green p-5 text-success-foreground lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-6 lg:p-6",
        className,
      )}
    >
      <div className="flex flex-col gap-2">
        <Icon aria-hidden className="size-7 text-brand-lime" />
        <h2 id={`option-offer-${context}`} className="font-display text-h2 text-balance">
          {title}
        </h2>
        <p className="text-small font-medium text-pretty text-border">{body}</p>
        {qr && data.hadQrBefore ? (
          <p className="text-small font-bold text-brand-lime">{t("qr.again")}</p>
        ) : null}
      </div>
      <div className="flex flex-col gap-4">
        <ul
          className={cn(
            "flex flex-col gap-2 text-small font-medium",
            // On phones the events list itself stays within reach of the first screen.
            context === "dashboard" && "max-lg:hidden",
          )}
        >
          {points.map((point) => (
            <li key={point} className="flex items-start gap-2">
              <CheckIcon
                aria-hidden
                strokeWidth={2.6}
                className="mt-0.5 size-4 shrink-0 text-brand-lime"
              />
              {point}
            </li>
          ))}
        </ul>
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:gap-4">
          {button}
          <Link
            href={details}
            className="text-small font-semibold underline underline-offset-4 focus-visible:ring-2 focus-visible:ring-brand-lime focus-visible:outline-none"
          >
            {t("details")}
          </Link>
        </div>
        <p className="text-xs font-medium text-border">{to("request.reassurance")}</p>
      </div>
    </section>
  );
}

async function requestButton(
  data: OptionOfferData,
  option: PaidOption,
  variant: "feature" | "compact" | "inline",
) {
  const tm = await getTranslations("myOptions");
  const labels = await getRequestLabels();
  return (
    <OptionRequestButton
      // Another option offered in the same place starts afresh.
      key={option}
      eventId={data.eventId}
      options={[option]}
      phoneKnown={data.phoneKnown}
      labels={{ ...labels, cta: option === "qr_scan" ? tm("requestQr") : tm("requestCard") }}
      tone={variant === "feature" ? "lime" : "primary"}
      testId="offer-request"
    />
  );
}

async function offerCopy(data: OptionOfferData, context: OfferContext, option: PaidOption) {
  const t = await getTranslations("optionOffer");
  if (option === "custom_card") return { title: t("card.title"), body: t("card.body") };
  switch (context) {
    case "dashboard":
      return {
        // Isolated: the title may be in another script than the page.
        title: t("qr.dashboard.title", { title: `⁨${data.title}⁩` }),
        body: t("qr.dashboard.body", { days: data.daysLeft, count: data.registered }),
      };
    case "registrants":
      return { title: t("qr.registrants.title"), body: t("qr.registrants.body") };
    case "draft":
      return { title: t("qr.draft.title"), body: t("qr.draft.body") };
    case "checkin":
      return { title: t("qr.checkin.title"), body: t("qr.checkin.body") };
    default:
      return {
        title: t("qr.overview.title"),
        body: t("qr.overview.body", { count: data.registered }),
      };
  }
}

/**
 * The share panel, wrapped so that the organizer's first share offers the QR option once
 * in a dialog (`OfferAfterShare`), while the option is still available for the event.
 */
export async function ShareWithOffer({
  eventId,
  locale,
  children,
}: {
  eventId: string;
  locale: Locale;
  children: React.ReactNode;
}) {
  const data = await getOptionOffer(eventId, locale);
  if (!data?.open || data.stages.qr_scan !== "available") return children;
  const t = await getTranslations("optionOffer.dialog");
  const to = await getTranslations("options.qr");
  return (
    <OfferAfterShare
      eventId={eventId}
      labels={{ title: t("title"), body: t("body"), later: t("later"), close: t("close") }}
      points={[to("card"), to("scan"), to("report")]}
      action={await requestButton(data, "qr_scan", "compact")}
    >
      {children}
    </OfferAfterShare>
  );
}
