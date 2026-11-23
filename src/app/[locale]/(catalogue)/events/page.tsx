import { parseCalendarSearchParams } from "@/features/events/lib/calendar-filters";
import { landingPath, resolveCalendarCanonical } from "@/features/events/lib/seo-canonical";
import { getLanding } from "@/features/events/landing";
import { connection } from "next/server";
import { buildMetadata } from "@/lib/seo/metadata";
import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";

import { PageHeader } from "@/components/page-header";
import { InstallBanner } from "@/features/install/components/install-banner";
import { Calendar } from "@/features/events/components/calendar";

export async function generateMetadata({
  searchParams,
}: PageProps<"/[locale]/events">): Promise<Metadata> {
  const t = await getTranslations("calendar");
  const filters = parseCalendarSearchParams(await searchParams);
  const locale = await getLocale();
  const resolved = resolveCalendarCanonical(filters);
  if (resolved.path !== "/events") {
    await connection();
    const kind = filters.cities.length
      ? "city"
      : filters.domains.length
        ? "domain"
        : filters.types.length
          ? "type"
          : "month";
    const data = await getLanding(
      kind,
      filters.cities[0] ?? filters.domains[0] ?? filters.types[0] ?? "",
      locale,
      new Date().toISOString().slice(0, 10),
    );
    if (!data) {
      resolved.path = "/events";
      resolved.noindex = true;
    } else {
      resolved.path = landingPath(kind, data.slug);
      if (data.page.items.length === 0) resolved.noindex = true;
    }
  }
  return buildMetadata({
    title: t("title"),
    description: t("description"),
    path: resolved.path,
    noindex: resolved.noindex,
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
  const install = await getTranslations("install");
  return (
    <div className="flex flex-col gap-4">
      <InstallBanner
        trigger="calendar"
        description={install("calendar")}
        install={install("action")}
        dismiss={install("dismiss")}
      />
      <PageHeader title={t("title")} />
      <Calendar searchParams={searchParams} />
    </div>
  );
}
