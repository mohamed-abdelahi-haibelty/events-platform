import type { Metadata } from "next";
import { getLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { MainContent } from "@/components/shell/main-content";
import { localizedName } from "@/features/taxonomy/lib/names";
import {
  listCities,
  listDomains,
  listEventTypes,
  type TaxonomyEntry,
} from "@/features/taxonomy/queries";
import { serverEnv } from "@/lib/env";

export const metadata: Metadata = {
  title: "Taxonomy",
  robots: { index: false, follow: false },
};

function List({
  name,
  entries,
  locale,
}: {
  name: string;
  entries: TaxonomyEntry[];
  locale: Awaited<ReturnType<typeof getLocale>>;
}) {
  return (
    <section data-list={name} className="flex flex-col gap-2">
      <h2 className="text-h2">{name}</h2>
      <ul className="flex flex-col gap-1">
        {entries.map((entry) => (
          <li key={entry.id} data-slug={entry.slug}>
            {localizedName(entry, locale)}
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * Rendered per request (never prerendered, so builds need no database). The lists come
 * from the cached queries: after the first request, a browser test proves that a change
 * made directly in the database is not read again.
 */
async function Lists() {
  await connection();
  const locale = await getLocale();
  const [domains, eventTypes, cities] = await Promise.all([
    listDomains(),
    listEventTypes(),
    listCities(),
  ]);
  return (
    <>
      <List name="domains" entries={domains} locale={locale} />
      <List name="event-types" entries={eventTypes} locale={locale} />
      <List name="cities" entries={cities} locale={locale} />
    </>
  );
}

/** Reference lists as the cached queries return them. Not available in production. */
export default function TaxonomyPage() {
  if (serverEnv.APP_ENV === "production") notFound();
  return (
    <MainContent className="gap-8 py-6 md:gap-8">
      <h1 className="text-h1">Taxonomy</h1>
      <Suspense>
        <Lists />
      </Suspense>
    </MainContent>
  );
}
