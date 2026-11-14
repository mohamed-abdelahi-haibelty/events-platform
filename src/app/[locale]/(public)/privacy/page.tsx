import { buildMetadata } from "@/lib/seo/metadata";
import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";

import { PageHeader } from "@/components/page-header";
import { Card } from "@/components/ui/card";
import { PRIVACY_POLICY_VERSION } from "@/lib/config";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("pages.privacy");
  return buildMetadata({
    title: t("title"),
    description: t("body"),
    path: "/privacy",
    locale: await getLocale(),
  });
}

/** Placeholder until the client supplies the text; the version is what registrations record. */
export default async function PrivacyPage() {
  const t = await getTranslations("pages.privacy");

  return (
    <>
      <PageHeader title={t("title")} />
      <Card>
        <p className="text-small font-semibold text-muted-foreground">
          {t("version", { version: PRIVACY_POLICY_VERSION })}
        </p>
        <p className="text-body">{t("body")}</p>
      </Card>
    </>
  );
}
