import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { LanguageSwitcher } from "@/components/language-switcher";
import { buttonVariants } from "@/components/ui/button-variants";
import { listScanEvents } from "@/features/scan/queries";
import { getPathname } from "@/lib/i18n/navigation";
import { PageHeader } from "@/components/page-header";
import { FormMessagesProvider } from "@/components/forms/form-messages-provider";
import { SignOutButtons } from "@/features/auth/components/sign-out-buttons";
import { AccountNavigation } from "@/features/profile/components/account-navigation";
import { ProfileForm } from "@/features/profile/components/profile-form";
import { EmailChangeForm } from "@/features/profile/components/email-change-form";
import { getProfileLabels } from "@/features/profile/components/form-labels";
import { saveProfileAction } from "@/features/profile/actions";
import { getOwnProfile } from "@/features/profile/queries";
import { listCities } from "@/features/taxonomy/queries";
import { localizedName } from "@/features/taxonomy/lib/names";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("navigation");
  return { title: t("profile") };
}
export default async function ProfilePage() {
  const locale = await getLocale();
  const t = await getTranslations("profile");
  const auth = await getTranslations("auth");
  // Enter the private request before reading reference data; builds have no user database.
  const profile = await getOwnProfile();
  if (!profile) return null;
  const [cities, labels, scanEvents, navigation] = await Promise.all([
    listCities(),
    getProfileLabels(),
    listScanEvents(locale, 1),
    getTranslations("navigation"),
  ]);
  return (
    <>
      <PageHeader title={t("title")} />
      <AccountNavigation />
      {scanEvents.length > 0 && (
        <a
          href={getPathname({ locale, href: "/scan" })}
          className={buttonVariants({ variant: "secondary" })}
        >
          {navigation("scan")}
        </a>
      )}
      <div className="mt-4 grid items-start gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <FormMessagesProvider>
          <div className="flex min-w-0 flex-col gap-4">
            <p className="rounded-md bg-brand-sky p-4 text-small">{t("snapshotNote")}</p>
            <ProfileForm
              initial={profile}
              cities={cities.map((entry) => ({
                id: entry.id,
                label: localizedName(entry, locale),
              }))}
              labels={labels}
              action={saveProfileAction}
            />
          </div>
          <div className="flex min-w-0 flex-col gap-4">
            <EmailChangeForm
              labels={{
                title: t("changeEmail"),
                newEmail: t("newEmail"),
                sendCode: t("sendCode"),
                code: t("code"),
                confirm: t("confirmEmail"),
                hint: t("codeSent"),
                saved: t("emailChanged"),
                saving: t("saving"),
                change: t("changeAddress"),
              }}
            />
            <LanguageSwitcher className="self-start" />
            <SignOutButtons labels={{ one: auth("signOut"), all: auth("signOutAll") }} />
          </div>
        </FormMessagesProvider>
      </div>
    </>
  );
}
