import { buildMetadata } from "@/lib/seo/metadata";
import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";

import { PageHeader } from "@/components/page-header";
import { Card } from "@/components/ui/card";
import { DATA_REQUEST_DUE_DAYS, PRIVACY_POLICY_VERSION } from "@/lib/config";
import { Link } from "@/lib/i18n/navigation";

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
      <PageHeader title={t("title")} titleClassName="lg:text-[40px]" />
      <Card>
        <p className="text-small font-semibold text-muted-foreground">
          {t("version", { version: PRIVACY_POLICY_VERSION })}
        </p>
        <p className="text-body">{t("body")}</p>
      </Card>
      <Card className="mt-4 flex flex-col gap-3" aria-labelledby="privacy-rights">
        <p className="text-small font-semibold text-muted-foreground">{t("legalNotice")}</p>
        <h2 id="privacy-rights" className="font-display text-h2 font-extrabold">
          {t("rightsTitle")}
        </h2>
        <p className="text-body">{t("rightsIntro")}</p>
        <ul className="flex list-disc flex-col gap-1 ps-5 text-body">
          <li>{t("rightAccess")}</li>
          <li>{t("rightRectification")}</li>
          <li>{t("rightDeletion")}</li>
        </ul>
        <p className="text-body">{t("rightsDelay", { days: String(DATA_REQUEST_DUE_DAYS) })}</p>
        <Link href="/profile/privacy" className="font-semibold underline underline-offset-4">
          {t("rightsAction")}
        </Link>
      </Card>
    </>
  );
}
