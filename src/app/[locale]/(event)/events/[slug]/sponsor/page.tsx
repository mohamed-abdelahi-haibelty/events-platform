import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { z } from "zod";

import { ShieldCheckIcon } from "lucide-react";

import { EmptyState } from "@/components/empty-state";
import { CloudImage } from "@/components/media/cloud-image";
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
    // Phones: one column (green event tile, then the form). Desktops: the event and a
    // privacy note on the start side, the form beside them, as the design draws it.
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 lg:grid lg:max-w-none lg:grid-cols-[500px_minmax(0,1fr)] lg:items-start">
      <div className="flex flex-col gap-4 lg:gap-3">
        <Card
          tone="green"
          className="relative gap-2 lg:gap-0.5 lg:rounded-xl lg:bg-card lg:p-2.5 lg:pb-6 lg:text-foreground"
        >
          {event.coverPublicId ? (
            <CloudImage
              family="cover"
              publicId={event.coverPublicId}
              alt=""
              sizes="480px"
              className="mb-3 hidden aspect-auto h-60 overflow-hidden rounded-lg lg:block"
            />
          ) : null}
          <Badge variant="sponsor" className="self-start lg:absolute lg:start-5.5 lg:top-5.5">
            {t("eyebrow")}
          </Badge>
          <p
            className="font-display text-h3 lg:px-2.5 lg:text-[26px] lg:leading-tight"
            lang={event.translation.locale}
            dir={getDirection(event.translation.locale)}
          >
            <bdi>{event.translation.title}</bdi>
          </p>
          <p className="text-small lg:px-2.5 lg:text-sm lg:font-medium lg:text-muted-foreground">
            {where}
          </p>
          {event.sponsorContactName ? (
            <p className="text-small lg:px-2.5 lg:pt-1">
              {t("contactName", { name: event.sponsorContactName })}
            </p>
          ) : null}
        </Card>
        <p className="hidden items-start gap-3 rounded-xl bg-brand-sky px-5 py-4 text-sm font-medium lg:flex">
          <ShieldCheckIcon aria-hidden className="mt-0.5 size-5 shrink-0" />
          {t("intro")}
        </p>
      </div>
      <Card className="gap-4 lg:rounded-xl lg:p-6.5">
        <div className="flex flex-col gap-1">
          <h1 className="font-display text-h1 lg:text-[34px]">{t("title")}</h1>
          <p className="text-small text-muted-foreground lg:hidden">{t("intro")}</p>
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
