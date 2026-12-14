import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getMessages, getTranslations } from "next-intl/server";
import { z } from "zod";

import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { OrganizerTemplateDecision } from "@/features/cards/components/organizer-template-decision";
import { ResendCardsForm } from "@/features/cards/components/resend-cards-form";
import { RegistrationCard } from "@/features/cards/components/registration-card";
import { getOrganizerTemplateReview } from "@/features/cards/template-queries";
import { redirectToOptions } from "@/features/organizers/option-redirect";
import { templateSample } from "@/features/cards/template-samples";
import type { Locale } from "@/lib/config";
import { Link } from "@/lib/i18n/navigation";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("cardTemplates");
  return { title: t("review.title"), robots: { index: false } };
}

export default async function OrganizerCardTemplatePage({
  params,
}: PageProps<"/[locale]/organizer/events/[id]/card-template">) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const locale = (await getLocale()) as Locale;
  const view = await getOrganizerTemplateReview(id, locale);
  // Without the custom card option the page does not exist: its owner is offered the option.
  if (!view) return redirectToOptions(id, "card-template");
  const t = await getTranslations("cardTemplates");
  const { review, assigned, event, organizer, qrEnabled, alreadyResent } = view;
  const reviewing = review?.status === "pending";
  const template = reviewing ? review.config : (assigned ?? review?.config);
  const sample = template ? await templateSample(locale) : null;
  const messages = await getMessages();
  return (
    <>
      {/* Wide screens: the sidebar's Options entry leads back. */}
      <Link
        href={{ pathname: "/organizer/events/[id]/options", params: { id } }}
        className="inline-flex min-h-11 items-center underline lg:hidden"
      >
        {t("review.back")}
      </Link>
      <div className="contents lg:flex lg:flex-col lg:gap-1">
        <PageHeader title={t("review.title")} />
        <p className="font-bold lg:text-sm lg:font-medium lg:text-muted-foreground">
          {event.title}
        </p>
      </div>
      {review?.status === "changes_requested" ? (
        <div role="status" className="rounded-lg bg-muted p-tile">
          <p className="font-bold">{t("review.changesRequested")}</p>
          <p dir="auto" className="wrap-anywhere">
            {review.comment}
          </p>
        </div>
      ) : null}
      {template && sample ? (
        // Wide screens (design): the card on the start side, the decision beside it.
        <section className="grid max-w-xl min-w-0 gap-4 rounded-lg bg-card p-tile xl:max-w-none xl:grid-cols-[minmax(0,7fr)_minmax(0,4fr)] xl:items-start xl:gap-gutter xl:bg-transparent xl:p-0">
          <div className="contents xl:grid xl:min-w-0 xl:gap-4 xl:rounded-lg xl:bg-card xl:p-tile">
            <h2 className="font-display text-h3 font-extrabold">{t("review.eventPreview")}</h2>
            <p>{t("review.sampleParticipant")}</p>
            <RegistrationCard
              card={{
                ...sample,
                event,
                organizer,
                template,
                state: qrEnabled ? "valid" : "no_qr",
                qrToken: qrEnabled ? "v1.sample.preview" : null,
              }}
            />
          </div>
          {reviewing ? (
            <div className="contents xl:grid xl:gap-3 xl:rounded-lg xl:bg-card xl:p-tile">
              <NextIntlClientProvider
                messages={{
                  cardTemplates: messages.cardTemplates,
                  boundary: messages.boundary,
                  forms: messages.forms,
                  validation: messages.validation,
                }}
              >
                <OrganizerTemplateDecision key={review.id} eventId={id} reviewId={review.id} />
              </NextIntlClientProvider>
            </div>
          ) : assigned ? (
            <p role="status" className="xl:rounded-lg xl:bg-card xl:p-tile">
              {t("review.live")}
            </p>
          ) : null}
        </section>
      ) : (
        <EmptyState message={t("review.waiting")} />
      )}
      {assigned ? (
        <section className="grid max-w-xl gap-3 rounded-lg bg-card p-tile">
          <h2 className="font-display text-h3 font-extrabold">{t("resend.title")}</h2>
          {alreadyResent ? (
            <p role="status">{t("resend.queued")}</p>
          ) : (
            <NextIntlClientProvider
              messages={{
                cardTemplates: messages.cardTemplates,
                boundary: messages.boundary,
                forms: messages.forms,
                validation: messages.validation,
              }}
            >
              <ResendCardsForm eventId={id} />
            </NextIntlClientProvider>
          )}
        </section>
      ) : null}
    </>
  );
}
