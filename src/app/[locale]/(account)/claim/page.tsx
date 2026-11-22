import { ArrowLeftIcon, ClockIcon, InfoIcon, ShieldCheckIcon } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { z } from "zod";

import { CloudImage } from "@/components/media/cloud-image";
import { MediaMessagesProvider } from "@/components/media/media-messages-provider";
import { AutomaticPushOffer } from "@/features/notifications/components/automatic-push-offer";
import { buttonVariants } from "@/components/ui/button-variants";
import { Card } from "@/components/ui/card";
import { ClaimForm } from "@/features/claims/components/claim-form";
import { claimRefusal } from "@/features/claims/lib/rules";
import { getClaimPage } from "@/features/claims/queries";
import { requireCompletedProfile } from "@/features/profile/queries";
import { localizedName } from "@/features/taxonomy/lib/names";
import { listCities } from "@/features/taxonomy/queries";
import { DEFAULT_TIME_ZONE, type Locale } from "@/lib/config";
import { getAppFormatter } from "@/lib/i18n/format";
import { getPathname, Link } from "@/lib/i18n/navigation";
import { cn } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("claims.page");
  return { title: t("metaTitle"), robots: { index: false, follow: false } };
}

const searchSchema = z.object({ event: z.string().trim().min(1).max(200) });

/**
 * Claim an event added by the platform (`?event=<slug>`; a query, not a route parameter,
 * so the account shell stays static). Needs a completed profile and an organizer
 * record: without one, the person applies first and comes back here (one path); a
 * pending application's claim waits for that application's approval.
 */
export default async function ClaimEventPage({ searchParams }: PageProps<"/[locale]/claim">) {
  const locale = (await getLocale()) as Locale;
  const parsed = searchSchema.safeParse(await searchParams);
  if (!parsed.success) notFound();
  const slug = parsed.data.event;
  const here = getPathname({ locale, href: { pathname: "/claim", query: { event: slug } } });
  // Enter the private request first; builds have no user database.
  await requireCompletedProfile(here, locale);
  const page = await getClaimPage(slug, locale);
  if (!page) notFound();
  const { event, organizer, pendingClaim } = page;
  const t = await getTranslations("claims.page");
  const cities = await listCities();
  const city = cities.find((entry) => entry.id === event.cityId);
  const date = getAppFormatter({ locale, timeZone: event.timezone }).dateTime(
    event.startsAt,
    "eventCardDate",
  );
  const refusal = claimRefusal({
    event,
    organizerStatus: organizer?.status ?? null,
    hasPendingClaim: pendingClaim !== null,
  });
  const eventHref = { pathname: "/events/[slug]" as const, params: { slug: event.slug } };

  let body;
  if (refusal === "EVENT_NOT_CLAIMABLE")
    body = (
      <Card className="gap-2 p-4 lg:p-6">
        <h2 className="font-display text-h3">{t("closedTitle")}</h2>
        <p className="text-small text-muted-foreground">{t("closedText")}</p>
      </Card>
    );
  else if (refusal === "CLAIM_PENDING" && pendingClaim)
    body = (
      <Card role="status" className="gap-2 p-4 lg:p-6">
        <h2 className="flex items-center gap-2 font-display text-h3">
          <ClockIcon aria-hidden className="size-5 shrink-0" />
          {t("pendingTitle")}
        </h2>
        <p className="text-small">
          {t("pendingText", {
            date: getAppFormatter({ locale, timeZone: DEFAULT_TIME_ZONE }).dateTime(
              pendingClaim.createdAt,
              "eventDayMonth",
            ),
          })}
        </p>
      </Card>
    );
  else if (refusal === "ORGANIZER_REQUIRED")
    body = (
      <Card className="gap-3 p-4 lg:p-6">
        <h2 className="font-display text-h3">{t("applyTitle")}</h2>
        <p className="text-small text-muted-foreground">{t("applyText")}</p>
        <Link
          href={{ pathname: "/become-organizer", query: { claim: event.slug } }}
          className={cn(buttonVariants(), "lg:self-start")}
        >
          {t("applyAction")}
        </Link>
      </Card>
    );
  else if (refusal || !organizer)
    body = (
      <Card className="p-4 lg:p-6">
        <p className="text-small">{t("suspendedText")}</p>
      </Card>
    );
  else
    body = (
      <>
        {organizer.status === "pending" ? (
          <p className="flex gap-3 rounded-md bg-brand-peach p-4 text-small font-medium">
            <InfoIcon aria-hidden className="size-5 shrink-0" />
            {t("pendingOrganizerNote")}
          </p>
        ) : null}
        <MediaMessagesProvider>
          <ClaimForm
            eventId={event.id}
            labels={{
              organization: t("organization"),
              organizationValue: `${organizer.name} (${
                organizer.status === "approved"
                  ? t("organizerStatus.approved")
                  : t("organizerStatus.pending")
              })`,
              message: t("message"),
              messageHint: t("messageHint"),
              evidence: t("evidence"),
              evidenceHint: t("evidenceHint"),
              submit: t("submit"),
              sending: t("sending"),
            }}
          />
        </MediaMessagesProvider>
      </>
    );

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-3">
      <Link
        href={eventHref}
        className={cn(buttonVariants({ variant: "icon" }), "bg-card")}
        aria-label={t("back")}
      >
        <ArrowLeftIcon aria-hidden className="rtl:-scale-x-100" />
      </Link>
      <div className="flex flex-col gap-0.5">
        <h1 className="font-display text-h1">{t("title")}</h1>
        <p className="text-small text-muted-foreground">{t("subtitle")}</p>
      </div>
      <Card className="flex-row items-center gap-3 p-3">
        {event.coverPublicId ? (
          <CloudImage
            family="cover"
            publicId={event.coverPublicId}
            alt=""
            sizes="96px"
            className="aspect-video w-24 shrink-0 rounded-sm object-cover"
          />
        ) : null}
        <div className="flex min-w-0 flex-col gap-0.5">
          <Link
            href={eventHref}
            className="font-bold underline-offset-4 hover:underline"
            dir="auto"
          >
            {event.title}
          </Link>
          <p className="text-small text-muted-foreground">
            {[date, event.isOnline ? null : city && localizedName(city, locale)]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>
      </Card>
      <p className="flex gap-3 rounded-md bg-brand-sky p-4 text-small font-medium">
        <ShieldCheckIcon aria-hidden className="size-5 shrink-0" />
        {t("verify")}
      </p>
      {body}
      {organizer?.status === "pending" ? (
        <AutomaticPushOffer source="organizer_application" milestoneId={organizer.id} />
      ) : null}
    </div>
  );
}
