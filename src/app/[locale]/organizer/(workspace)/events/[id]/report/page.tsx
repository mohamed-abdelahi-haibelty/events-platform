import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { z } from "zod";

import { OptionOffer } from "@/features/options/components/option-offer";
import { ReportView } from "@/features/reports/components/report-view";
import { getReport } from "@/features/reports/queries";
import type { Locale } from "@/lib/config";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("report");
  return { title: t("metaTitle"), robots: { index: false } };
}

/** An event's participation report for its organizer, with its print (PDF) version. */
export default async function EventReportPage({
  params,
}: PageProps<"/[locale]/organizer/events/[id]/report">) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const locale = (await getLocale()) as Locale;
  const view = await getReport(id, locale);
  if (!view) notFound();
  return (
    <ReportView
      view={view}
      locale={locale}
      offer={<OptionOffer eventId={id} locale={locale} context="report" />}
    />
  );
}
