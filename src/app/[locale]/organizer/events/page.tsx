import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { z } from "zod";

import { PageHeader } from "@/components/page-header";
import { OwnEventList } from "@/features/events/components/authoring/own-event-list";
import { countOwnEvents, listOwnEvents, OWN_EVENT_FILTERS } from "@/features/events/owner-queries";
import { getOrganizerForUser } from "@/features/organizers/queries";
import type { Locale } from "@/lib/config";
import { parseKeysetCursor } from "@/lib/keyset-cursor";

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
  const [t, page, counts] = await Promise.all([
    getTranslations("navigation"),
    listOwnEvents(organizer.id, status, parseKeysetCursor(cursor), locale),
    countOwnEvents(organizer.id),
  ]);
  return (
    <>
      <PageHeader title={t("myEvents")} />
      <p className="mt-1 mb-3 text-small text-muted-foreground">{organizer.name}</p>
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
