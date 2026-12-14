import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { connection } from "next/server";
import { z } from "zod";

import { eventCanonicalUrl } from "@/features/events/calendar-entry";
import { DraftOverview } from "@/features/events/components/authoring/draft-overview";
import { SharePanel } from "@/features/events/components/authoring/share-panel";
import { getEventForOwner } from "@/features/events/queries";
import { OptionOffer, ShareWithOffer } from "@/features/options/components/option-offer";
import { EventOverview } from "@/features/registrations/components/registrants/event-overview";
import { getEventOverview } from "@/features/registrations/registrants";
import { getInquirySummary } from "@/features/sponsors/queries";
import type { Locale } from "@/lib/config";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("eventOverview");
  return { title: t("metaTitle"), robots: { index: false } };
}

/**
 * What opening an event shows its organizer. Before publication: what is left to fill
 * in and the button that sends it. Afterwards: key numbers, the next step and shortcuts.
 */
export default async function EventOverviewPage({
  params,
}: PageProps<"/[locale]/organizer/events/[id]/overview">) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const locale = (await getLocale()) as Locale;
  const [overview, sponsorInquiries] = await Promise.all([
    getEventOverview(id, locale),
    getInquirySummary(id),
  ]);
  if (!overview) notFound();
  const { status } = overview.event;
  if (status === "draft" || status === "submitted" || status === "rejected") {
    // Authorized above: the event is the organizer's own.
    const event = await getEventForOwner(id);
    if (!event) notFound();
    await connection();
    return (
      <DraftOverview
        event={event}
        now={new Date()}
        offer={<OptionOffer eventId={id} locale={locale} context="draft" />}
      />
    );
  }
  const { event } = overview;
  return (
    <EventOverview
      overview={overview}
      locale={locale}
      sponsorInquiries={sponsorInquiries}
      sharePanel={
        <ShareWithOffer eventId={id} locale={locale}>
          <SharePanel
            title={event.title}
            canonicalUrl={eventCanonicalUrl(event.slug, locale)}
            slug={event.slug}
          />
        </ShareWithOffer>
      }
      offer={<OptionOffer eventId={id} locale={locale} context="overview" />}
    />
  );
}
