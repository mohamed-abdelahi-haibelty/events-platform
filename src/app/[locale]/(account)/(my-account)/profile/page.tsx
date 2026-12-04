import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { ShieldCheckIcon } from "lucide-react";

import { LanguageSwitcher } from "@/components/language-switcher";
import { StatusBadge } from "@/components/status-badge";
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
  const complete = [
    profile.firstName,
    profile.lastName,
    profile.birthDate,
    profile.phone,
    profile.cityId,
  ].every((value) => Boolean(value?.trim()));
  return (
    <>
      <div className="flex flex-col lg:gap-1">
        <PageHeader title={t("title")} titleClassName="lg:text-[32px]" />
        <p className="hidden text-body text-muted-foreground lg:block">{t("subtitle")}</p>
      </div>
      <AccountNavigation />
      {scanEvents.length > 0 && (
        <a
          href={getPathname({ locale, href: "/scan" })}
          className={buttonVariants({ variant: "secondary" })}
        >
          {navigation("scan")}
        </a>
      )}
      {/* From `lg`: the details tile across, then the email and session tiles side by side. */}
      <div className="mt-4 grid items-start gap-4 lg:mt-0">
        <FormMessagesProvider>
          <div className="flex min-w-0 flex-col gap-4">
            <p className="rounded-md bg-brand-sky p-4 text-small lg:hidden">{t("snapshotNote")}</p>
            <ProfileForm
              columns={3}
              header={
                <div className="hidden items-center justify-between gap-3 lg:col-span-3 lg:flex">
                  <h2 className="font-display text-h2 font-extrabold">{t("information")}</h2>
                  {complete ? <StatusBadge status="present" label={t("complete")} /> : null}
                </div>
              }
              note={
                <p className="hidden items-center gap-2 text-small lg:flex">
                  <ShieldCheckIcon aria-hidden className="size-4.5 shrink-0" />
                  {t("snapshotNote")}
                </p>
              }
              initial={profile}
              cities={cities.map((entry) => ({
                id: entry.id,
                label: localizedName(entry, locale),
              }))}
              labels={labels}
              action={saveProfileAction}
            />
          </div>
          <div className="flex min-w-0 flex-col gap-4 lg:grid lg:grid-cols-2 lg:items-start">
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
            <div className="flex min-w-0 flex-col gap-4">
              <LanguageSwitcher className="self-start" />
              <SignOutButtons labels={{ one: auth("signOut"), all: auth("signOutAll") }} />
            </div>
          </div>
        </FormMessagesProvider>
      </div>
    </>
  );
}
