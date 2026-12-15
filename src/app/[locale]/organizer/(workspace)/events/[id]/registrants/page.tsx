import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { z } from "zod";

import { OptionOffer } from "@/features/options/components/option-offer";
import { RegistrantsView } from "@/features/registrations/components/registrants/registrants-view";
import { parseRegistrantFilters } from "@/features/registrations/lib/registrants";
import { getRegistrantsView } from "@/features/registrations/registrants";
import type { Locale } from "@/lib/config";
import { parseKeysetCursor } from "@/lib/keyset-cursor";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("registrants");
  return { title: t("metaTitle"), robots: { index: false } };
}

/** An event's registrants for its organizer; anyone else finds nothing here. */
export default async function RegistrantsPage({
  params,
  searchParams,
}: PageProps<"/[locale]/organizer/events/[id]/registrants">) {
  const [{ id }, raw] = await Promise.all([params, searchParams]);
  if (!z.uuid().safeParse(id).success) notFound();
  const locale = (await getLocale()) as Locale;
  const filters = parseRegistrantFilters(raw);
  const cursor = parseKeysetCursor(typeof raw.cursor === "string" ? raw.cursor : null);
  // A page reached with "Previous" carries `before`; `cursor` wins if both are present.
  const before = cursor
    ? null
    : parseKeysetCursor(typeof raw.before === "string" ? raw.before : null);
  const order = raw.order === "oldest" ? "oldest" : "newest";
  const page = z.coerce
    .number()
    .int()
    .min(1)
    .max(100_000)
    .catch(1)
    .parse(raw.page ?? 1);
  const view = await getRegistrantsView({ eventId: id, filters, cursor, before, order, locale });
  if (!view) notFound();
  return (
    <RegistrantsView
      view={view}
      filters={filters}
      order={order}
      page={page}
      locale={locale}
      offer={<OptionOffer eventId={id} locale={locale} context="registrants" />}
    />
  );
}
