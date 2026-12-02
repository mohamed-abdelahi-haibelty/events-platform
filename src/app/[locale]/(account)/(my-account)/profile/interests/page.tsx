import { getLocale, getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/page-header";
import { FormMessagesProvider } from "@/components/forms/form-messages-provider";
import { AccountNavigation } from "@/features/profile/components/account-navigation";
import { InterestsForm } from "@/features/profile/components/interests-form";
import { getInterestsLabels } from "@/features/profile/components/form-labels";
import { saveInterestsAction } from "@/features/profile/actions";
import { listOwnInterests } from "@/features/profile/queries";
import { listDomains } from "@/features/taxonomy/queries";
import { localizedName } from "@/features/taxonomy/lib/names";

export async function generateMetadata() {
  const t = await getTranslations("profile");
  return { title: t("interests") };
}
export default async function InterestsPage() {
  const locale = await getLocale();
  const t = await getTranslations("profile");
  const selected = await listOwnInterests();
  const [domains, labels] = await Promise.all([listDomains(), getInterestsLabels()]);
  return (
    <>
      <PageHeader title={t("interests")} />
      <AccountNavigation />
      <div className="mt-4 max-w-2xl">
        <FormMessagesProvider>
          <InterestsForm
            domains={domains.map((entry) => ({
              id: entry.id,
              label: localizedName(entry, locale),
            }))}
            selected={selected}
            labels={labels}
            action={saveInterestsAction}
          />
        </FormMessagesProvider>
      </div>
    </>
  );
}
