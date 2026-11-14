import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { LanguageSwitcher } from "@/components/language-switcher";
import { PageHeader } from "@/components/page-header";
import { SignOutButtons } from "@/features/auth/components/sign-out-buttons";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("navigation");
  return { title: t("profile") };
}

export default async function ProfilePage() {
  const t = await getTranslations("navigation");
  const tSignIn = await getTranslations("auth");

  return (
    <>
      <PageHeader title={t("profile")} />
      <p className="mb-4">{tSignIn("ready")}</p>
      <LanguageSwitcher className="self-start" />
      <SignOutButtons labels={{ one: tSignIn("signOut"), all: tSignIn("signOutAll") }} />
    </>
  );
}
