import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { z } from "zod";

import { EmptyState } from "@/components/empty-state";
import { FormMessagesProvider } from "@/components/forms/form-messages-provider";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button-variants";
import { Card } from "@/components/ui/card";
import { getPublishedEventBySlug } from "@/features/events/queries";
import { submitSponsorInquiryAction } from "@/features/sponsors/actions";
import { InquiryForm } from "@/features/sponsors/components/inquiry-form";
import { acceptsSponsorInquiries } from "@/features/sponsors/lib/rules";
import { localizedName } from "@/features/taxonomy/lib/names";
import { listCities } from "@/features/taxonomy/queries";
import { TURNSTILE_TEST_SITE_KEY } from "@/lib/auth/turnstile";
import type { Locale } from "@/lib/config";
import { publicEnv, serverEnv } from "@/lib/env";
import { getDirection } from "@/lib/i18n/direction";
import { getAppFormatter } from "@/lib/i18n/format";
import { Link } from "@/lib/i18n/navigation";

const slugSchema = z.string().trim().min(1).max(200);

async function readEvent(params: PageProps<"/[locale]/events/[slug]/sponsor">["params"]) {
  const parsed = slugSchema.safeParse((await params).slug);
  if (!parsed.success) return null;
  return getPublishedEventBySlug(parsed.data, await getLocale());
}

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/events/[slug]/sponsor">): Promise<Metadata> {
  const event = await readEvent(params);
  if (!event) notFound();
  const t = await getTranslations("sponsors.form");
  // One form per event: the "For sponsors" page and the event page are the ones to index.
  return {
    title: t("metaTitle", { title: event.translation.title }),
    robots: { index: false, follow: true },
  };
}

/** Allowed to block: the content must be in the HTML (see the event layout). */
export const instant = false;

/**
 * The sponsor contact form of one event, for anyone (no account). Cached event data;
 * the sponsor contact's email is never part of the page.
 */
export default async function SponsorInquiryPage({
  params,
}: PageProps<"/[locale]/events/[slug]/sponsor">) {
  const event = await readEvent(params);
  if (!event) notFound();
  const locale: Locale = await getLocale();
  await connection();
  const t = await getTranslations("sponsors.form");
  const backToEvent = (
    <Link
      href={{ pathname: "/events/[slug]", params: { slug: event.slug } }}
      className={buttonVariants({ variant: "secondary" })}
    >
      {t("backToEvent")}
    </Link>
  );
  const open = acceptsSponsorInquiries({
    status: event.status,
    seekingSponsors: event.seekingSponsors,
    organizerId: event.organizerId,
    // The public read joins approved organizers only.
    organizerStatus: event.organizer ? "approved" : null,
  });
  if (!open)
    return (
      <div className="flex flex-col items-start gap-4">
        <EmptyState message={t("unavailable")} />
        {backToEvent}
      </div>
    );

  const cities = await listCities(true);
  const city = cities.find((entry) => entry.id === event.cityId);
  const format = getAppFormatter({ locale, timeZone: event.timezone });
  const where = [
    format.dateTime(event.startsAt, "eventCardDate"),
    city && localizedName(city, locale),
  ]
    .filter(Boolean)
    .join(" · ");
  const siteKey =
    publicEnv.NEXT_PUBLIC_TURNSTILE_SITE_KEY ??
    (serverEnv.APP_ENV === "production" ? "" : TURNSTILE_TEST_SITE_KEY);

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-4">
      <Card tone="green" className="gap-2">
        <Badge variant="sponsor" className="self-start">
          {t("eyebrow")}
        </Badge>
        <p
          className="font-display text-h3"
          lang={event.translation.locale}
          dir={getDirection(event.translation.locale)}
        >
          <bdi>{event.translation.title}</bdi>
        </p>
        <p className="text-small">{where}</p>
        {event.sponsorContactName ? (
          <p className="text-small">{t("contactName", { name: event.sponsorContactName })}</p>
        ) : null}
      </Card>
      <Card className="gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="font-display text-h1">{t("title")}</h1>
          <p className="text-small text-muted-foreground">{t("intro")}</p>
        </div>
        <FormMessagesProvider>
          <InquiryForm
            eventId={event.id}
            siteKey={siteKey}
            action={submitSponsorInquiryAction}
            labels={{
              name: t("name"),
              company: t("company"),
              email: t("email"),
              phone: t("phone"),
              message: t("message"),
              messageHint: t("messageHint"),
              honeypot: t("honeypot"),
              consent: t("consent"),
              submit: t("submit"),
              successTitle: t("successTitle"),
              successBody: t("successBody"),
            }}
          >
            {backToEvent}
          </InquiryForm>
        </FormMessagesProvider>
      </Card>
    </div>
  );
}
