import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { z } from "zod";

import { OptionsView } from "@/features/options/components/options-view";
import { getEventOptions } from "@/features/options/queries";
import { Link } from "@/lib/i18n/navigation";
import type { Locale } from "@/lib/config";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("options");
  return { title: t("metaTitle"), robots: { index: false } };
}

/** An event's plan and paid options for its organizer; anyone else finds nothing here. */
export default async function EventOptionsPage({
  params,
}: PageProps<"/[locale]/organizer/events/[id]/options">) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const locale = (await getLocale()) as Locale;
  const view = await getEventOptions(id, locale);
  if (!view) notFound();
  const t = await getTranslations("cardTemplates");
  return (
    <>
      <OptionsView view={view} locale={locale} />
      {view.event.customCardEnabled && view.event.status !== "cancelled" ? (
        <Link
          href={{ pathname: "/organizer/events/[id]/card-template", params: { id } }}
          className="inline-flex min-h-11 w-fit items-center font-bold underline"
        >
          {t("review.title")}
        </Link>
      ) : null}
      {view.event.customCardEnabled && view.event.status !== "cancelled" ? (
        <Link
          href={{ pathname: "/organizer/events/[id]/card", params: { id } }}
          className="inline-flex min-h-11 w-fit items-center font-bold underline"
        >
          {t("artworkLink")}
        </Link>
      ) : null}
    </>
  );
}
