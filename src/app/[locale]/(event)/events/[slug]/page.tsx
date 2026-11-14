import { buildMetadata } from "@/lib/seo/metadata";
import { ogImageUrl } from "@/lib/cloudinary/url";
import type { Metadata } from "next";
import { getLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { z } from "zod";

import { EventDetail } from "@/features/events/components/event-page/event-detail";
import { getPublishedEventBySlug } from "@/features/events/queries";
import type { Locale } from "@/lib/config";

/** Slugs are short; anything else cannot be an event and is answered with 404. */
const slugSchema = z.string().trim().min(1).max(200);

async function readEvent(params: PageProps<"/[locale]/events/[slug]">["params"]) {
  const parsed = slugSchema.safeParse((await params).slug);
  if (!parsed.success) return null;
  const locale: Locale = await getLocale();
  return getPublishedEventBySlug(parsed.data, locale);
}

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/events/[slug]">): Promise<Metadata> {
  const event = await readEvent(params);
  if (!event) return { robots: { index: false } };
  return buildMetadata({
    title: event.translation.title,
    description:
      event.translation.summary ?? event.translation.description ?? event.translation.title,
    path: { pathname: "/events/[slug]", params: { slug: event.slug } },
    locale: await getLocale(),
    ...(event.coverPublicId ? { image: ogImageUrl(event.coverPublicId) } : {}),
  });
}

/** Allowed to block: the content must be in the HTML (see the event layout). */
export const instant = false;

/**
 * The public event page. Cached data (no database query while the cache holds);
 * rendered per request because the call to action depends on the current time.
 * Unknown, draft, submitted, rejected and archived events answer 404.
 */
export default async function EventPage({ params }: PageProps<"/[locale]/events/[slug]">) {
  const event = await readEvent(params);
  if (!event) notFound();
  const locale: Locale = await getLocale();
  await connection();
  return <EventDetail event={event} locale={locale} now={new Date()} />;
}
