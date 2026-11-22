import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";

import { PageHeader } from "@/components/page-header";
import { buttonVariants } from "@/components/ui/button-variants";
import { Card } from "@/components/ui/card";
import { DATA_REQUEST_DUE_DAYS } from "@/lib/config";
import { Link } from "@/lib/i18n/navigation";
import { buildMetadata } from "@/lib/seo/metadata";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("pages.accountDeleted");
  return buildMetadata({
    title: t("title"),
    description: t("body", { days: String(DATA_REQUEST_DUE_DAYS) }),
    path: "/account-deleted",
    locale: await getLocale(),
    noindex: true,
  });
}

/** Shown after a deletion request deactivated the account (the browser is signed out). */
export default async function AccountDeletedPage() {
  const t = await getTranslations("pages.accountDeleted");
  return (
    <>
      <PageHeader title={t("title")} />
      <Card className="flex flex-col gap-3" data-testid="account-deleted">
        <p className="text-body">{t("body", { days: String(DATA_REQUEST_DUE_DAYS) })}</p>
        <Link href="/" className={buttonVariants({ variant: "secondary" })}>
          {t("home")}
        </Link>
      </Card>
    </>
  );
}
