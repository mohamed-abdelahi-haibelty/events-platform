import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";

import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { buttonVariants } from "@/components/ui/button-variants";
import { CardMessagesProvider } from "@/features/cards/components/card-messages-provider";
import { MyCards } from "@/features/cards/components/my-cards";
import { listOwnCards } from "@/features/cards/queries";
import type { Locale } from "@/lib/config";
import { getPathname, Link } from "@/lib/i18n/navigation";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("navigation");
  return { title: t("registrations") };
}

/** The signed-in person's registration cards, also kept on the device for offline use. */
export default async function RegistrationsPage() {
  const locale: Locale = await getLocale();
  const [cards, t] = await Promise.all([listOwnCards(locale), getTranslations("navigation")]);
  const tCards = await getTranslations("cardPage.myCards");

  return (
    <>
      <PageHeader title={t("registrations")} />
      {cards.length === 0 ? (
        <EmptyState
          message={tCards("empty")}
          action={
            <Link href="/events" className={buttonVariants()}>
              {tCards("browse")}
            </Link>
          }
        />
      ) : (
        <CardMessagesProvider>
          <MyCards
            listPath={getPathname({ locale, href: "/registrations" })}
            cards={cards.map((card) => ({
              cardToken: card.cardToken,
              path: getPathname({
                locale,
                href: { pathname: "/cards/[cardToken]", params: { cardToken: card.cardToken } },
              }),
              title: card.title,
              startsAt: card.startsAt.toISOString(),
              endsAt: card.endsAt.toISOString(),
              timeZone: card.timeZone,
              status: card.status,
            }))}
          />
        </CardMessagesProvider>
      )}
    </>
  );
}
