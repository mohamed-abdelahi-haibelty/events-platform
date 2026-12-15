import { ChevronDownIcon } from "lucide-react";
import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { connection } from "next/server";

import { FormMessagesProvider } from "@/components/forms/form-messages-provider";
import { buttonVariants } from "@/components/ui/button-variants";
import {
  EVENT_BADGE,
  eventStatusLabels,
} from "@/features/events/components/authoring/own-event-list";
import {
  OptionOverviewList,
  OptionsExplained,
} from "@/features/options/components/option-overview";
import { listOptionOverview } from "@/features/options/queries";
import { getOrganizerForUser } from "@/features/organizers/queries";
import type { Locale } from "@/lib/config";
import { Link } from "@/lib/i18n/navigation";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("myOptions");
  return { title: t("title"), robots: { index: false } };
}

/**
 * Every event of the organizer with where each paid option stands (not added, requested,
 * on), so it is clear that options are bought per event and which events have them.
 * Upcoming events offer the one-tap request right here.
 */
export default async function MyOptionsPage() {
  const organizer = await getOrganizerForUser();
  if (organizer?.status !== "approved") return null;
  await connection();
  const locale = (await getLocale()) as Locale;
  const t = await getTranslations("myOptions");
  const [{ upcoming, past, phone }, labels] = await Promise.all([
    listOptionOverview(organizer.id, locale),
    eventStatusLabels(),
  ]);
  const statuses = Object.fromEntries(
    (Object.keys(EVENT_BADGE) as (keyof typeof EVENT_BADGE)[]).map((status) => [
      status,
      { badge: EVENT_BADGE[status], label: labels[status] },
    ]),
  );
  const shared = { locale, phoneKnown: phone !== null, statuses };

  return (
    <div className="flex flex-col gap-5">
      <header className="flex max-w-3xl flex-col gap-1.5">
        <h1 className="font-display text-h1">{t("title")}</h1>
        <p className="text-sm text-pretty text-muted-foreground lg:text-body">{t("lead")}</p>
      </header>
      <OptionsExplained />
      {upcoming.length === 0 && past.length === 0 ? (
        <div className="flex flex-col items-start gap-3 rounded-lg bg-card p-5">
          <p className="text-sm font-semibold">{t("empty")}</p>
          <Link href="/organizer/events/new" className={buttonVariants({ size: "md" })}>
            {t("create")}
          </Link>
        </div>
      ) : null}
      {upcoming.length > 0 ? (
        <section aria-labelledby="upcoming" className="flex flex-col gap-2.5">
          <h2 id="upcoming" className="font-display text-h2">
            {t("upcoming")}
          </h2>
          <FormMessagesProvider>
            <OptionOverviewList events={upcoming} {...shared} />
          </FormMessagesProvider>
        </section>
      ) : null}
      {past.length > 0 ? (
        <details className="group">
          <summary className="flex min-h-12 w-fit cursor-pointer list-none items-center gap-2 rounded-sm text-sm font-bold focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none [&::-webkit-details-marker]:hidden">
            {t("past", { count: past.length })}
            <ChevronDownIcon
              aria-hidden
              className="size-5 transition-transform duration-180 ease-out-soft group-open:rotate-180 motion-reduce:transition-none"
            />
          </summary>
          <OptionOverviewList events={past} past {...shared} />
        </details>
      ) : null}
    </div>
  );
}
