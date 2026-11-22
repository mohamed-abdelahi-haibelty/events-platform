import { getLocale } from "next-intl/server";
import { connection } from "next/server";
import { LandingPage } from "@/features/events/components/landing-page";
import { landingMetadata, landingViewport } from "@/features/events/landing";
import { z } from "zod";
import { notFound } from "next/navigation";

export const instant = false;
async function context({ params }: PageProps<"/[locale]/events/domain/[slug]">) {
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
export async function generateViewport(props: PageProps<"/[locale]/events/domain/[slug]">) {
  const { slug, locale } = await context(props);
  return landingViewport("domain", slug, locale);
}
export async function generateMetadata(props: PageProps<"/[locale]/events/domain/[slug]">) {
  const { slug, locale, day } = await context(props);
  return landingMetadata("domain", slug, locale, day);
}
export default async function Page(props: PageProps<"/[locale]/events/domain/[slug]">) {
  return <LandingPage kind="domain" {...await context(props)} />;
}
