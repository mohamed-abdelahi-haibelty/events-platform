import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";

import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { buttonVariants } from "@/components/ui/button-variants";
import { CardMessagesProvider } from "@/features/cards/components/card-messages-provider";
import { cardPath } from "@/features/cards/queries";
import {
  CancelOutcomeProvider,
  CancelRegistration,
} from "@/features/registrations/components/cancel-registration";
import { canCancelRegistration } from "@/features/registrations/lib/my-events";
import { getMyRegistrationByCard } from "@/features/registrations/my-events";
import type { Locale } from "@/lib/config";
import { getAppFormatter } from "@/lib/i18n/format";
import { requireUser } from "@/lib/authz";
import { getPathname, Link, redirect } from "@/lib/i18n/navigation";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("cancelRegistration");
  return { title: t("pageTitle"), robots: { index: false, follow: false } };
}

/**
 * Where the card email's "cancel my registration" link leads: sign-in is required (the
 * proxy guards the account paths; an expired session goes to sign-in and back), and
 * only the owner's registration is found. The confirmation is shown
 * in the page; an already cancelled or no longer cancellable registration says so.
 */
export default async function CancelRegistrationPage({
  params,
}: PageProps<"/[locale]/registrations/cancel/[cardToken]">) {
  const locale: Locale = await getLocale();
  const { cardToken } = await params;
  const actor = await requireUser();
  if (!actor.ok) {
    if (actor.code === "UNAUTHENTICATED") {
      const here = getPathname({
        locale,
        href: { pathname: "/registrations/cancel/[cardToken]", params: { cardToken } },
      });
      redirect({ locale, href: { pathname: "/sign-in", query: { next: here } } });
    }
    notFound();
  }
  const found = await getMyRegistrationByCard(cardToken, locale);
  if (!found) notFound();
  const { item, now } = found;
  const { event } = item;
  const t = await getTranslations("cancelRegistration");
  const tList = await getTranslations("myEvents");
  const format = getAppFormatter({ locale, timeZone: event.timeZone });
  const date = format.dateTime(event.startsAt, "eventCardDate");
  const cancellable = canCancelRegistration({
    status: item.status,
    eventStatus: event.status,
    endsAt: event.endsAt,
    now,
    daysPresent: item.daysPresent,
  });

  return (
    <CardMessagesProvider>
      <CancelOutcomeProvider>
        <div className="mx-auto flex w-full max-w-lg flex-col gap-gutter">
          <PageHeader title={t("pageTitle")} />
          <div className="flex flex-col items-start gap-1 rounded-lg bg-card p-4">
            <p className="font-bold">{event.title}</p>
            <p className="text-small text-muted-foreground">
              {event.city ? tList("dateCity", { date, city: event.city }) : date}
            </p>
            {item.status === "cancelled" ? (
              <StatusBadge status="cancelled" label={tList("status.cancelled")} />
            ) : null}
          </div>
          {cancellable ? (
            <div className="rounded-lg bg-card p-5">
              <CancelRegistration
                mode="inline"
                cardToken={item.cardToken}
                eventTitle={event.title}
                eventSlug={event.slug}
                keepHref="/registrations"
              />
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              <p role="status" className="rounded-lg bg-brand-sky p-4 text-small font-medium">
                {item.status === "cancelled" ? t("already") : t("notAllowed")}
              </p>
              <a href={cardPath(locale, item.cardToken)} className={buttonVariants({ size: "md" })}>
                {tList("actions.card")}
              </a>
              <Link
                href="/registrations"
                className={buttonVariants({ variant: "secondary", size: "md" })}
              >
                {t("back")}
              </Link>
            </div>
          )}
        </div>
      </CancelOutcomeProvider>
    </CardMessagesProvider>
  );
}
