import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { z } from "zod";

import { PlusIcon } from "lucide-react";

import { PageHeader } from "@/components/page-header";
import { buttonVariants } from "@/components/ui/button-variants";
import { OwnEventList } from "@/features/events/components/authoring/own-event-list";
import { countOwnEvents, listOwnEvents, OWN_EVENT_FILTERS } from "@/features/events/owner-queries";
import { getOrganizerForUser } from "@/features/organizers/queries";
import type { Locale } from "@/lib/config";
import { Link } from "@/lib/i18n/navigation";
import { parseKeysetCursor } from "@/lib/keyset-cursor";
import { cn } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("navigation");
  return { title: t("myEvents") };
}

const searchSchema = z.object({
  status: z.enum(OWN_EVENT_FILTERS).catch("all").default("all"),
  cursor: z.string().max(200).optional().catch(undefined),
});

/** The approved organizer's events (the layout gate shows anyone else the status). */
export default async function OrganizerEventsPage({
  searchParams,
}: PageProps<"/[locale]/organizer/events">) {
  const organizer = await getOrganizerForUser();
  if (organizer?.status !== "approved") return null;
  const { status, cursor } = searchSchema.parse(await searchParams);
  const locale = (await getLocale()) as Locale;
  const [t, te, page, counts] = await Promise.all([
    getTranslations("navigation"),
    getTranslations("organizerEvents"),
    listOwnEvents(organizer.id, status, parseKeysetCursor(cursor), locale),
    countOwnEvents(organizer.id),
  ]);
  return (
    <>
      <div className="flex items-center justify-between gap-3 lg:mb-3.5">
        <div className="flex min-w-0 flex-col">
          <PageHeader title={t("myEvents")} />
          <p className="mt-1 mb-3 text-small text-muted-foreground lg:mb-0 lg:text-sm lg:font-medium">
            {organizer.name}
            {/* The count is a desktop line (mockup); phones show the filter counts. */}
            <span className="hidden lg:inline"> · {te("count", { count: counts.all })}</span>
          </p>
        </div>
        <Link
          href="/organizer/events/new"
          className={cn(
            buttonVariants({ variant: "secondary" }),
            "hidden h-11 bg-primary px-4 text-primary-foreground lg:inline-flex",
          )}
        >
          <PlusIcon aria-hidden />
          {te("create")}
        </Link>
      </div>
      <OwnEventList
        items={page.items}
        next={page.next}
        counts={counts}
        filter={status}
        locale={locale}
      />
    </>
  );
}
