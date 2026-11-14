import { buildMetadata } from "@/lib/seo/metadata";
import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";

import { PageHeader } from "@/components/page-header";
import { Calendar } from "@/features/events/components/calendar";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("calendar");
  return buildMetadata({
    title: t("title"),
    description: t("description"),
    path: "/events",
    locale: await getLocale(),
  });
}

/** Allowed to block: results must be in the HTML (see the catalogue layout). */
export const instant = false;

/**
 * The public calendar. The filtered list depends on the URL query (and, for "For
 * you", on the reader), so it renders per request from cached reads.
 */
export default async function EventsPage({ searchParams }: PageProps<"/[locale]/events">) {
  const t = await getTranslations("calendar");
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t("title")} />
      <Calendar searchParams={searchParams} />
    </div>
  );
}
