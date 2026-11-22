import { getLocale } from "next-intl/server";
import { connection } from "next/server";
import { LandingPage } from "@/features/events/components/landing-page";
import { landingMetadata, landingViewport } from "@/features/events/landing";
import { z } from "zod";
import { notFound } from "next/navigation";

export const instant = false;
async function context({ params }: PageProps<"/[locale]/events/city/[slug]">) {
  const values = await params;
  const slug = z
    .string()
    .max(64)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
    .safeParse(values.slug);
  if (!slug.success) notFound();
  await connection();
  return { slug: slug.data, locale: await getLocale(), day: new Date().toISOString().slice(0, 10) };
}
export async function generateViewport(props: PageProps<"/[locale]/events/city/[slug]">) {
  const { slug, locale } = await context(props);
  return landingViewport("city", slug, locale);
}
export async function generateMetadata(props: PageProps<"/[locale]/events/city/[slug]">) {
  const { slug, locale, day } = await context(props);
  return landingMetadata("city", slug, locale, day);
}
export default async function Page(props: PageProps<"/[locale]/events/city/[slug]">) {
  return <LandingPage kind="city" {...await context(props)} />;
}
