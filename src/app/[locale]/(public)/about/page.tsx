import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { PageHeader } from "@/components/page-header";
import { Card } from "@/components/ui/card";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("pages.about");
  return { title: t("title") };
}

export default async function AboutPage() {
  const t = await getTranslations("pages.about");

  return (
    <>
      <PageHeader title={t("title")} />
      <Card>
        <p className="text-body">{t("body")}</p>
      </Card>
    </>
  );
}
