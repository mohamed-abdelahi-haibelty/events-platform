import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { PageHeader } from "@/components/page-header";
import { WorkspacePlaceholder } from "@/components/shell/workspace-placeholder";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("navigation");
  return { title: t("create") };
}

export default async function CreateEventPage() {
  const [t, tSignIn] = await Promise.all([getTranslations("navigation"), getTranslations("auth")]);

  return (
    <>
      <PageHeader title={t("create")} />
      <WorkspacePlaceholder message={tSignIn("ready")} />
    </>
  );
}
