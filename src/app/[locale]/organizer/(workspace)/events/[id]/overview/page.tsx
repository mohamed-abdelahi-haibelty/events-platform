import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { z } from "zod";

import { EventOverview } from "@/features/registrations/components/registrants/event-overview";
import { getEventOverview } from "@/features/registrations/registrants";
import { getInquirySummary } from "@/features/sponsors/queries";
import type { Locale } from "@/lib/config";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("eventOverview");
  return { title: t("metaTitle"), robots: { index: false } };
}

/** An event's dashboard for its organizer: key numbers and shortcuts. */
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
  return <EventOverview overview={overview} locale={locale} sponsorInquiries={sponsorInquiries} />;
}
