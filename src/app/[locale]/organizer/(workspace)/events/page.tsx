import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { connection } from "next/server";
import { z } from "zod";

import { Building2Icon, LifeBuoyIcon, SparklesIcon } from "lucide-react";

import { PageHeader } from "@/components/page-header";
import {
  OWN_EVENT_SEARCH_MAX,
  OwnEventList,
} from "@/features/events/components/authoring/own-event-list";
import { OWN_EVENT_VIEWS, ownEventListView } from "@/features/events/lib/own-event-views";
import { countOwnEvents, listOwnEvents, OWN_EVENT_STATUSES } from "@/features/events/owner-queries";
import { OptionOffer } from "@/features/options/components/option-offer";
import { soonestEventWithoutQr } from "@/features/options/queries";
import { getOrganizerForUser } from "@/features/organizers/queries";
import type { Locale } from "@/lib/config";
import { Link } from "@/lib/i18n/navigation";
import { parseKeysetCursor } from "@/lib/keyset-cursor";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("navigation");
  return { title: t("myEvents") };
}

const PAGE_LINK =
  "inline-flex min-h-11 items-center gap-1.5 rounded-full bg-card px-4 text-small font-semibold focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none [&_svg]:size-4";

const searchSchema = z.object({
  view: z.enum(OWN_EVENT_VIEWS).optional().catch(undefined),
  status: z.enum(OWN_EVENT_STATUSES).optional().catch(undefined),
  q: z
    .string()
    .trim()
    .max(OWN_EVENT_SEARCH_MAX)
    .optional()
    .catch(undefined)
    .transform((value) => value || undefined),
  cursor: z.string().max(200).optional().catch(undefined),
});

/** The approved organizer's events (the layout gate shows anyone else the status). */
export default async function OrganizerEventsPage({
  searchParams,
}: PageProps<"/[locale]/organizer/events">) {
  const organizer = await getOrganizerForUser();
  if (organizer?.status !== "approved") return null;
  const search = searchSchema.parse(await searchParams);
  const locale = (await getLocale()) as Locale;
  await connection();
  const now = new Date();
  const q = search.q ?? null;
  const [counts, found] = await Promise.all([
    countOwnEvents(organizer.id, now),
    // While searching, the tabs count the matching events.
    q ? countOwnEvents(organizer.id, now, q) : null,
  ]);
  const query = {
    view: ownEventListView({ view: search.view ?? null, q }, counts),
    status: search.status ?? null,
    q,
  };
  const te = await getTranslations("organizerEvents");
  const ts = await getTranslations("organizerSidebar");
  const [t, page, offered] = await Promise.all([
    getTranslations("navigation"),
    listOwnEvents(organizer.id, query, parseKeysetCursor(search.cursor ?? null), locale, now),
    // The soonest event still without the QR option is offered it above the list.
    soonestEventWithoutQr(organizer.id, now),
  ]);
  return (
    <>
      {/* No create button here: the sidebar has it on desktop, the list ends with it on phones. */}
      {/* Phones keep the title and the line as two items of the page column. */}
      <div className="contents lg:mb-2 lg:block">
        <PageHeader title={t("myEvents")} />
        <p className="mt-1 mb-3 text-small text-muted-foreground lg:mb-0 lg:text-sm lg:font-medium">
          {/* Isolated: the name may be in another script than the page. */}
          <bdi>{organizer.name}</bdi>
          {/* The count is a desktop line; phones show the tab counts. */}
          <span className="hidden lg:inline"> · {te("count", { count: counts.all })}</span>
        </p>
      </div>
      {/* Phones have no sidebar: the organizer's other pages, under the title. */}
      <nav aria-label={t("organizerLabel")} className="mb-3 flex flex-wrap gap-2 lg:hidden">
        <Link href="/organizer/options" className={PAGE_LINK}>
          <SparklesIcon aria-hidden />
          {ts("myOptions")}
        </Link>
        <Link href="/organizer/settings" className={PAGE_LINK}>
          <Building2Icon aria-hidden />
          {ts("settings")}
        </Link>
        <Link href="/organizer/support" className={PAGE_LINK}>
          <LifeBuoyIcon aria-hidden />
          {ts("support")}
        </Link>
      </nav>
      {offered ? (
        <OptionOffer eventId={offered} locale={locale} context="dashboard" className="mb-4" />
      ) : null}
      <OwnEventList
        items={page.items}
        next={page.next}
        counts={counts}
        found={found}
        query={query}
        locale={locale}
      />
    </>
  );
}
