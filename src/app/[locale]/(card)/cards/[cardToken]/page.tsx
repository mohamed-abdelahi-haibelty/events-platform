import { ArrowLeftIcon, LockIcon } from "lucide-react";
import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { connection } from "next/server";

import { buttonVariants } from "@/components/ui/button-variants";
import { CardActions } from "@/features/cards/components/card-actions";
import { CardMessagesProvider } from "@/features/cards/components/card-messages-provider";
import { CardOfflineStatus } from "@/features/cards/components/card-offline-status";
import { RegistrationCard } from "@/features/cards/components/registration-card";
import { getCardByToken } from "@/features/cards/queries";
import { getSession } from "@/lib/authz";
import type { Locale } from "@/lib/config";
import { getAppFormatter } from "@/lib/i18n/format";
import { getPathname, Link } from "@/lib/i18n/navigation";
import { qrPath } from "@/lib/qr/matrix";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("cardPage");
  return { title: t("metaTitle"), robots: { index: false, follow: false } };
}

/**
 * A registration card by its link. The unguessable token is the access: no sign-in
 * needed, and the page shows nothing beyond the card. Per request, private, noindex;
 * every online view saves it on the device for offline use.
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
  const { slug } = card.event;

  return (
    <CardMessagesProvider>
      <div className="flex items-center justify-between pt-3 print:hidden">
        <Link
          href={isOwner ? "/registrations" : { pathname: "/events/[slug]", params: { slug } }}
          className={buttonVariants({ variant: "icon" })}
        >
          <ArrowLeftIcon aria-hidden className="rtl:-scale-x-100" />
          <span className="sr-only">{t("back")}</span>
        </Link>
      </div>
      <header className="print:hidden">
        <h1 className="font-display text-h1 font-extrabold">{t("title")}</h1>
        <p className="text-small font-medium text-muted-foreground">
          {t("subtitle", {
            title: card.event.title,
            date: format.dateTime(card.event.startsAt, "eventCardDate"),
          })}
        </p>
      </header>
      {isOwner ? null : (
        <p className="flex items-start gap-3 rounded-lg bg-brand-sky p-4 text-small font-medium print:hidden">
          <LockIcon aria-hidden className="mt-0.5 size-4 shrink-0" />
          {t("linkNotice")}
        </p>
      )}
      <RegistrationCard card={card} priority />
      <CardActions
        qr={card.qrToken ? qrPath(card.qrToken) : null}
        icsHref={`/api/events/${encodeURIComponent(slug)}/ics?locale=${locale}`}
        imageName={`card-${card.reference}.png`}
      />
      <CardOfflineStatus
        card={{
          cardToken,
          path,
          title: card.event.title,
          startsAt: card.event.startsAt.toISOString(),
          timeZone: card.event.timeZone,
          status: card.state === "cancelled" ? "cancelled" : "confirmed",
        }}
        alsoSave={isOwner ? [listPath] : []}
      />
    </CardMessagesProvider>
  );
}
