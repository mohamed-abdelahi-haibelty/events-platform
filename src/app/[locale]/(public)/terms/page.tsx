import { buildMetadata } from "@/lib/seo/metadata";
import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";

import { PageHeader } from "@/components/page-header";
import { Card } from "@/components/ui/card";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("pages.terms");
  return buildMetadata({
    title: t("title"),
    description: t("body"),
    path: "/terms",
    locale: await getLocale(),
  });
}

export default async function TermsPage() {
  const t = await getTranslations("pages.terms");

  return (
    <>
      <PageHeader title={t("title")} titleClassName="lg:text-[40px]" />
      <Card>
        <p className="text-body">{t("body")}</p>
      </Card>
    </>
  );
}
