import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { z } from "zod";

import { CheckInView } from "@/features/checkin/components/check-in-view";
import { getCheckInScreen, normalizeCheckInQuery } from "@/features/checkin/queries";
import { OptionOffer } from "@/features/options/components/option-offer";
import type { Locale } from "@/lib/config";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("checkIn");
  return { title: t("metaTitle"), robots: { index: false } };
}

/** An event's check-in screen for its organizer; anyone else finds nothing here. */
export default async function CheckInPage({
  params,
  searchParams,
}: PageProps<"/[locale]/organizer/events/[id]/check-in">) {
  const [{ id }, raw] = await Promise.all([params, searchParams]);
  if (!z.uuid().safeParse(id).success) notFound();
  const locale = (await getLocale()) as Locale;
  const day = z.uuid().safeParse(raw.day);
  const screen = await getCheckInScreen({
    eventId: id,
    dayId: day.success ? day.data : null,
    q: normalizeCheckInQuery(raw.q),
    locale,
  });
  if (!screen) notFound();
  return (
    <CheckInView
      screen={screen}
      locale={locale}
      offer={<OptionOffer eventId={id} locale={locale} context="checkin" />}
    />
  );
}
