import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("notFound");
  return { title: t("title") };
}

/**
 * Any address under a locale that matches no page: answers 404 with the translated
 * not-found page inside the public layout (header, bottom bar, footer).
 */
export default function UnknownPage() {
  notFound();
}
