import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("notFound");
  return { title: t("title") };
}

/**
 * Any address under a locale that matches no page: answers 404 with the translated
 * not-found page (`../not-found.tsx`). It sits outside the area layouts because their
 * navigation reads the URL, which this route only knows at request time.
 */
export default function UnknownPage() {
  notFound();
}
