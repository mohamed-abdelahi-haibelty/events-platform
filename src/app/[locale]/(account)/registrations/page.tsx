import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { PageHeader } from "@/components/page-header";
import { SignInRequired } from "@/components/shell/sign-in-required";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("navigation");
  return { title: t("registrations") };
}

export default async function RegistrationsPage() {
  const [t, tSignIn] = await Promise.all([
    getTranslations("navigation"),
    getTranslations("signInRequired"),
  ]);

  return (
    <>
      <PageHeader title={t("registrations")} />
      <SignInRequired message={tSignIn("message")} />
    </>
  );
}
