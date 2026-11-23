import type { MetadataRoute } from "next";
import { connection } from "next/server";
import { getSitemapData } from "@/features/events/seo-queries";
import { landingPath } from "@/features/events/lib/seo-canonical";
import { LOCALES } from "@/lib/config";
import { languageAlternates, type SeoPath } from "@/lib/seo/metadata";

/** Defer the first cached read until a request: builds never connect to a database. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  await connection();
  const data = await getSitemapData();
  const entries: { path: SeoPath; lastModified?: Date }[] = [
    ...(
      ["/", "/events", "/about", "/install", "/sponsors", "/contact", "/privacy", "/terms"] as const
    ).map((path) => ({
      path,
    })),
    ...data.events.map(({ slug, lastModified }) => ({
      path: { pathname: "/events/[slug]" as const, params: { slug } },
      lastModified,
    })),
    ...data.organizers.map(({ slug, lastModified }) => ({
      path: { pathname: "/organizers/[slug]" as const, params: { slug } },
      lastModified,
    })),
    ...data.landings.map(({ kind, slug, lastModified }) => ({
      path: landingPath(kind, slug),
      lastModified,
    })),
    ...(data.monthModified
      ? [{ path: "/events/this-month" as const, lastModified: data.monthModified }]
      : []),
  ];
  return entries.flatMap(({ path, lastModified }) => {
    const languages = languageAlternates(path);
    return LOCALES.map((locale) => ({
      url: languages[locale],
      ...(lastModified ? { lastModified } : {}),
      alternates: { languages },
    }));
  });
}
