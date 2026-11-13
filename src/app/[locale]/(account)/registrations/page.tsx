import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { PageHeader } from "@/components/page-header";
import { WorkspacePlaceholder } from "@/components/shell/workspace-placeholder";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("navigation");
  return { title: t("registrations") };
}

export default async function RegistrationsPage() {
  const [t, tSignIn] = await Promise.all([getTranslations("navigation"), getTranslations("auth")]);

  return (
    <>
      <PageHeader title={t("registrations")} />
      <WorkspacePlaceholder message={tSignIn("ready")} />
    </>
  );
}
