import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { PageHeader } from "@/components/page-header";
import { SignInRequired } from "@/components/shell/sign-in-required";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("navigation");
  return { title: t("adminDashboard") };
}

export default async function AdminDashboardPage() {
  const [t, tSignIn] = await Promise.all([
    getTranslations("navigation"),
    getTranslations("signInRequired"),
  ]);

  return (
    <>
      <PageHeader title={t("adminDashboard")} />
      <SignInRequired message={tSignIn("message")} />
    </>
  );
}
