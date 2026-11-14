import { buildMetadata } from "@/lib/seo/metadata";
import type { Metadata } from "next";
import { getLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { z } from "zod";

import { OrganizerProfile } from "@/features/organizers/components/organizer-profile";
import { getPublicOrganizerBySlug } from "@/features/organizers/queries";
import type { Locale } from "@/lib/config";

const slugSchema = z.string().trim().min(1).max(200);

async function readOrganizer(params: PageProps<"/[locale]/organizers/[slug]">["params"]) {
  const parsed = slugSchema.safeParse((await params).slug);
  return parsed.success ? getPublicOrganizerBySlug(parsed.data) : null;
}

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/organizers/[slug]">): Promise<Metadata> {
  const organizer = await readOrganizer(params);
  if (!organizer) return { robots: { index: false } };
  return buildMetadata({
    title: organizer.name,
    description: organizer.description ?? organizer.name,
    path: { pathname: "/organizers/[slug]", params: { slug: organizer.slug } },
    locale: await getLocale(),
  });
}

/** Allowed to block: the content must be in the HTML (see the catalogue layout). */
export const instant = false;

/** An approved organizer's public page, from cached reads; any other organizer is 404. */
export default async function OrganizerPage({ params }: PageProps<"/[locale]/organizers/[slug]">) {
  const organizer = await readOrganizer(params);
  if (!organizer) notFound();
  const locale: Locale = await getLocale();
  return <OrganizerProfile organizer={organizer} locale={locale} />;
}
