import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/page-header";
import { FormMessagesProvider } from "@/components/forms/form-messages-provider";
import { AccountNavigation } from "@/features/profile/components/account-navigation";
import { PreferencesForm } from "@/features/profile/components/preferences-form";
import { getOwnProfile } from "@/features/profile/queries";

export async function generateMetadata() {
  const t = await getTranslations("profile");
  return { title: t("preferences") };
}
export default async function PreferencesPage() {
  const t = await getTranslations("profile");
  const language = await getTranslations("languageSwitcher");
  const profile = await getOwnProfile();
  if (!profile) return null;
  return (
    <>
      <PageHeader title={t("preferences")} />
      <AccountNavigation />
      <div className="mt-4 max-w-2xl">
        <FormMessagesProvider>
          <PreferencesForm
            initial={profile}
            languages={{
              fr: language("fr.name"),
              ar: language("ar.name"),
              en: language("en.name"),
            }}
            labels={{
              language: t("language"),
              reminders: t("reminders"),
              remindersHint: t("remindersHint"),
              save: t("save"),
              saving: t("saving"),
              saved: t("saved"),
            }}
          />
        </FormMessagesProvider>
      </div>
    </>
  );
}
