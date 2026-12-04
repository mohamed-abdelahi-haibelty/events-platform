import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";

import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { buttonVariants } from "@/components/ui/button-variants";
import { CardMessagesProvider } from "@/features/cards/components/card-messages-provider";
import { MyCards } from "@/features/cards/components/my-cards";
import { cardPath, listOwnCards } from "@/features/cards/queries";
import {
  MyEventsList,
  MyEventsTabs,
  NextEvent,
} from "@/features/registrations/components/my-events";
import { CancelOutcomeProvider } from "@/features/registrations/components/cancel-registration";
import { MyEventsTracker } from "@/features/registrations/components/my-events-tracker";
import { parseMyEventsSearch, registrationBadge } from "@/features/registrations/lib/my-events";
import { getMyEvents } from "@/features/registrations/my-events";
import type { Locale } from "@/lib/config";
import { getPathname, Link } from "@/lib/i18n/navigation";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("myEvents");
  return { title: t("title") };
}

/**
 * The account home for participants: the next event, then every registration in two
 * tabs (upcoming soonest first, past latest first), with the card, the calendar and
 * cancellation. The cards are also kept on the device; offline, the device's list shows.
 */
export default async function RegistrationsPage({
  searchParams,
}: PageProps<"/[locale]/registrations">) {
  const locale: Locale = await getLocale();
  const { scope, cursor } = parseMyEventsSearch(await searchParams);
  const [data, cards] = await Promise.all([
    getMyEvents({ scope, cursor, locale }),
    listOwnCards(locale),
  ]);
  const t = await getTranslations("myEvents");
  if (!data) notFound();

  const next =
    scope === "upcoming" && !cursor
      ? data.items.find(
          (item) =>
            registrationBadge({ status: item.status, eventStatus: item.event.status }) ===
            "confirmed",
        )
      : undefined;

  return (
    <CardMessagesProvider>
      <CancelOutcomeProvider>
        <MyEventsTracker tab={scope} />
        <MyCards
          listPath={getPathname({ locale, href: "/registrations" })}
          cards={cards.map((card) => ({
            cardToken: card.cardToken,
            path: cardPath(locale, card.cardToken),
            title: card.title,
            startsAt: card.startsAt.toISOString(),
            endsAt: card.endsAt.toISOString(),
            timeZone: card.timeZone,
            status: card.status,
            checkedInAt: card.checkedInAt?.toISOString() ?? null,
            designRevision: card.designRevision,
            cardColors: card.cardColors,
          }))}
        >
          <div className="flex flex-col gap-gutter">
            <PageHeader title={t("title")} titleClassName="lg:text-[32px]" />
            {next ? <NextEvent item={next} locale={locale} now={data.now} /> : null}
            <MyEventsTabs scope={scope} counts={data.counts} />
            {data.items.length === 0 ? (
              <EmptyState
                message={scope === "past" ? t("empty.past") : t("empty.upcoming")}
                action={
                  <Link href="/events" className={buttonVariants({ size: "md" })}>
                    {t("browse")}
                  </Link>
                }
              />
            ) : (
              <MyEventsList
                items={data.items}
                cardDetails={
                  new Map(
                    cards.map((card) => [
                      card.cardToken,
                      {
                        checkedInAt: card.checkedInAt,
                        cardColors: card.cardColors,
                      },
                    ]),
                  )
                }
                scope={scope}
                nextCursor={data.nextCursor}
                isFirstPage={!cursor}
                locale={locale}
                now={data.now}
              />
            )}
          </div>
        </MyCards>
      </CancelOutcomeProvider>
    </CardMessagesProvider>
  );
}
