import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";

import { PageHeader } from "@/components/page-header";
import { CalendarSkeleton } from "@/components/shell/skeletons";
import { Calendar } from "@/features/events/components/calendar";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("calendar");
  return { title: t("title"), description: t("description") };
}

/**
 * The public calendar. The heading is part of the static shell; the filtered list
 * depends on the URL query (and, for "For you", on the reader), so it renders per
 * request inside Suspense from cached reads.
 */
export default async function EventsPage({ searchParams }: PageProps<"/[locale]/events">) {
  const t = await getTranslations("calendar");
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t("title")} />
      <Suspense fallback={<CalendarSkeleton />}>
        <Calendar searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
