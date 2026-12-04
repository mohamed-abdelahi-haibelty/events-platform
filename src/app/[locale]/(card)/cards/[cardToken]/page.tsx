import { ArrowLeftIcon, CheckIcon, ChevronRightIcon, LockIcon } from "lucide-react";
import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { connection } from "next/server";

import { MainContent } from "@/components/shell/main-content";
import { SiteHeader } from "@/components/shell/site-header";
import { buttonVariants } from "@/components/ui/button-variants";
import { CardActions } from "@/features/cards/components/card-actions";
import { CardMessagesProvider } from "@/features/cards/components/card-messages-provider";
import { CardOfflineStatus } from "@/features/cards/components/card-offline-status";
import { CardPrintSheet } from "@/features/cards/components/card-print-sheet";
import { RegistrationCard } from "@/features/cards/components/registration-card";
import { getCardByToken } from "@/features/cards/queries";
import {
  CancelOutcomeProvider,
  CancelRegistration,
} from "@/features/registrations/components/cancel-registration";
import { canCancelRegistration } from "@/features/registrations/lib/my-events";
import { getSession } from "@/lib/authz";
import type { Locale } from "@/lib/config";
import { getAppFormatter } from "@/lib/i18n/format";
import { getPathname, Link } from "@/lib/i18n/navigation";
import { qrPath } from "@/lib/qr/matrix";
import { cn } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("cardPage");
  return { title: t("metaTitle"), robots: { index: false, follow: false } };
}

const CRUMB =
  "rounded-xs underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring";

/**
 * A registration card by its link. The unguessable token is the access: no sign-in
 * needed, and the page shows nothing beyond the card. Per request, private, noindex;
 * every online view saves it on the device for offline use. Phones: one column; desktop:
 * the card in a panel with the actions beside it. Printing gives the A4 sheet.
 */
export default async function CardPage({ params }: PageProps<"/[locale]/cards/[cardToken]">) {
  await connection();
  const locale: Locale = await getLocale();
  const { cardToken } = await params;
  const card = await getCardByToken(cardToken, locale);
  if (!card) notFound();

  const actor = await getSession();
  const isOwner = actor.ok && card.ownerId === actor.value.userId;
  const t = await getTranslations("cardPage");
  const format = getAppFormatter({ locale, timeZone: card.event.timeZone });
  const path = getPathname({
    locale,
    href: { pathname: "/cards/[cardToken]", params: { cardToken } },
  });
  const listPath = getPathname({ locale, href: "/registrations" });
  const { event, state } = card;
  const name = `${card.firstName} ${card.lastName}`;
  const date = format.dateTime(event.startsAt, "eventCardDate");
  const dateTime = format.dateTime(event.startsAt, "eventDateTime");
  const time = format.dateTime(event.startsAt, "eventTime");
  const venue = event.isOnline ? null : event.venue;
  const status =
    state === "cancelled" || state === "event_cancelled" || state === "past" ? state : "confirmed";
  const statusLabel = {
    confirmed: t("status.confirmed"),
    cancelled: t("status.cancelled"),
    event_cancelled: t("status.eventCancelled"),
    past: t("status.past"),
  };
  // Only the signed-in owner may cancel, and only while it is allowed.
  const cancellable =
    isOwner &&
    state !== "checked_in" &&
    canCancelRegistration({
      status: state === "cancelled" ? "cancelled" : "confirmed",
      eventStatus: state === "event_cancelled" ? "cancelled" : "published",
      endsAt: event.endsAt,
      now: new Date(),
    });
  const tCancel = await getTranslations("cancelRegistration");
  const doorTips = [t("door.show"), t("door.personal"), t("door.noQr")];

  return (
    <CardMessagesProvider>
      <CancelOutcomeProvider>
        <div className={cn("print:hidden", isOwner && "hidden lg:block")}>
          <SiteHeader />
        </div>
        <MainContent className="max-w-md px-4 pb-8 lg:max-w-content lg:px-8 print:m-0 print:max-w-none print:p-0">
          {isOwner ? (
            <>
              <div className="flex items-center pt-3 lg:hidden print:hidden">
                <Link href="/registrations" className={buttonVariants({ variant: "icon" })}>
                  <ArrowLeftIcon aria-hidden className="rtl:-scale-x-100" />
                  <span className="sr-only">{t("back")}</span>
                </Link>
              </div>
              <nav aria-label={t("breadcrumb.label")} className="hidden lg:block print:hidden">
                <ol className="flex items-center gap-2 text-small font-medium text-muted-foreground">
                  <li>
                    <Link href="/profile" className={CRUMB}>
                      {t("breadcrumb.account")}
                    </Link>
                  </li>
                  <ChevronRightIcon aria-hidden className="size-4 rtl:-scale-x-100" />
                  <li>
                    <Link href="/registrations" className={CRUMB}>
                      {t("breadcrumb.registrations")}
                    </Link>
                  </li>
                  <ChevronRightIcon aria-hidden className="size-4 rtl:-scale-x-100" />
                  <li aria-current="page" className="font-bold text-foreground">
                    {event.title}
                  </li>
                </ol>
              </nav>
            </>
          ) : null}

          <div className="grid items-start gap-gutter lg:grid-cols-[32.5rem_minmax(0,1fr)] lg:grid-rows-[auto_1fr] lg:gap-x-6 lg:gap-y-4 print:block">
            <header className="flex flex-col gap-3 lg:col-start-2 lg:row-start-1 print:hidden">
              {isOwner ? null : (
                <p className="flex items-start gap-3 rounded-lg bg-brand-sky p-4 text-small font-medium lg:items-center lg:rounded-md lg:px-4 lg:py-2.5">
                  <LockIcon aria-hidden className="mt-0.5 size-4 shrink-0 lg:mt-0" />
                  {t("linkNotice")}
                </p>
              )}
              <div className={cn(!isOwner && "sr-only lg:not-sr-only")}>
                <h1 className="font-display text-h1 font-extrabold lg:text-display lg:text-[40px]">
                  {isOwner ? (
                    <>
                      <span className="lg:hidden">{t("title")}</span>
                      <span className="hidden lg:inline">
                        {t("titleFor", { title: event.title })}
                      </span>
                    </>
                  ) : (
                    t("linkTitle")
                  )}
                </h1>
                {isOwner ? (
                  <>
                    <p className="text-small font-medium text-muted-foreground lg:hidden">
                      {t("subtitle", { title: event.title, date })}
                    </p>
                    <p className="hidden items-center gap-2 text-small text-muted-foreground lg:mt-1 lg:flex">
                      <span
                        className={cn(
                          "rounded-full px-2.5 py-0.5 text-caption font-bold text-foreground",
                          status === "confirmed" && "bg-brand-lime",
                          (status === "cancelled" || status === "event_cancelled") &&
                            "bg-destructive text-destructive-foreground",
                          status === "past" && "bg-brand-peach",
                        )}
                      >
                        {statusLabel[status]}
                      </span>
                      {t("registeredOn", {
                        date: format.dateTime(card.registeredAt, "eventDayMonth"),
                      })}
                      {status === "confirmed" ? ` · ${t("validOn", { date })}` : null}
                    </p>
                  </>
                ) : (
                  <p className="text-body text-muted-foreground lg:mt-2">
                    {card.organizer
                      ? t("linkSubtitleWith", {
                          title: event.title,
                          date: dateTime,
                          organizer: card.organizer.name,
                        })
                      : t("linkSubtitle", { title: event.title, date: dateTime })}
                  </p>
                )}
              </div>
            </header>

            <div className="lg:col-start-1 lg:row-span-2 lg:row-start-1 lg:rounded-xl lg:bg-card/50 lg:px-12.5 lg:py-9 print:p-0">
              <CardPrintSheet
                title={event.title}
                summary={[name, dateTime, venue].filter(Boolean).join(" · ")}
                reference={card.reference}
                landscape={"version" in card.template && card.template.orientation === "landscape"}
              >
                <RegistrationCard card={card} priority />
              </CardPrintSheet>
            </div>

            <div className="flex flex-col gap-gutter lg:col-start-2 lg:row-start-2 lg:gap-4 print:hidden">
              <CardActions
                qr={
                  card.qrToken
                    ? {
                        ...qrPath(card.qrToken),
                        name,
                        eventLine: [
                          event.title,
                          format.dateTime(event.startsAt, "cardDate"),
                          time,
                        ].join(" · "),
                        reference: card.reference,
                        checkedInAt: card.checkedInAt?.toISOString() ?? null,
                        timeZone: event.timeZone,
                      }
                    : null
                }
                icsHref={`/api/events/${encodeURIComponent(event.slug)}/ics?locale=${locale}`}
                imageName={`card-${card.reference}.png`}
              />
              <CardOfflineStatus
                card={{
                  cardToken,
                  path,
                  title: event.title,
                  ...(event.titleLocale ? { titleLocale: event.titleLocale } : {}),
                  startsAt: event.startsAt.toISOString(),
                  timeZone: event.timeZone,
                  checkedInAt: card.checkedInAt?.toISOString() ?? null,
                  designRevision: card.designRevision,
                  cardColors: card.cardColors,
                  status:
                    state === "cancelled" || state === "event_cancelled"
                      ? "cancelled"
                      : "confirmed",
                }}
                alsoSave={isOwner ? [listPath] : []}
              />
              {isOwner && status === "confirmed" ? (
                <section className="hidden rounded-lg bg-brand-sky p-4.5 lg:block">
                  <h2 className="text-body font-bold">{t("door.title")}</h2>
                  <ul className="mt-2 flex flex-col gap-1.5 text-small">
                    {doorTips.map((tip) => (
                      <li key={tip} className="flex items-center gap-2">
                        <CheckIcon aria-hidden className="size-4 shrink-0" />
                        {tip}
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}
              {cancellable ? (
                <CancelRegistration
                  mode="sheet"
                  cardToken={cardToken}
                  eventTitle={event.title}
                  eventSlug={event.slug}
                  trigger={{
                    label: tCancel("link"),
                    name: tCancel("link"),
                    // Desktop: a quiet link under the tiles, as the design draws it.
                    className: buttonVariants({
                      variant: "ghost",
                      width: "full",
                      className:
                        "lg:h-auto lg:w-fit lg:px-0 lg:py-0.5 lg:text-small lg:text-muted-foreground lg:underline lg:underline-offset-4 lg:hover:translate-y-0",
                    }),
                  }}
                />
              ) : null}
            </div>
          </div>
        </MainContent>
      </CancelOutcomeProvider>
    </CardMessagesProvider>
  );
}
