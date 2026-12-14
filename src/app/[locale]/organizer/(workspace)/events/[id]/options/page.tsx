import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { z } from "zod";

import { OPTIONS_ARRIVALS, OptionsView } from "@/features/options/components/options-view";
import { getEventOptions } from "@/features/options/queries";
import type { Locale } from "@/lib/config";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("options");
  return { title: t("metaTitle"), robots: { index: false } };
}

/** An event's paid options for its organizer; anyone else finds nothing here. */
export default async function EventOptionsPage({
  params,
  searchParams,
}: PageProps<"/[locale]/organizer/events/[id]/options">) {
  const [{ id }, { from }] = await Promise.all([params, searchParams]);
  if (!z.uuid().safeParse(id).success) notFound();
  const locale = (await getLocale()) as Locale;
  const view = await getEventOptions(id, locale);
  if (!view) notFound();
  const arrival = z.enum(OPTIONS_ARRIVALS).safeParse(from);
  return <OptionsView view={view} locale={locale} from={arrival.success ? arrival.data : null} />;
}
