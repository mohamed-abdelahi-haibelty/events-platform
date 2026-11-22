import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";

import { MediaMessagesProvider } from "@/components/media/media-messages-provider";
import { PageHeader } from "@/components/page-header";
import { updateOrganizerProfileAction } from "@/features/organizers/actions";
import { getProfileFieldLabels } from "@/features/organizers/components/application-labels";
import { SettingsForm } from "@/features/organizers/components/settings-form";
import { getOrganizerForUser } from "@/features/organizers/queries";
import { localizedName } from "@/features/taxonomy/lib/names";
import { listCities } from "@/features/taxonomy/queries";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("navigation");
  return { title: t("settings") };
}

/** Public profile of the approved organizer (the layout gate shows anyone else the status). */
export default async function OrganizerSettingsPage() {
  const organizer = await getOrganizerForUser();
  if (organizer?.status !== "approved") return null;
  const locale = await getLocale();
  const t = await getTranslations("organizerSettings");
  const tNavigation = await getTranslations("navigation");
  const [fields, cities] = await Promise.all([getProfileFieldLabels(), listCities()]);
  return (
    <>
      <PageHeader title={tNavigation("settings")} />
      <p className="mt-1 mb-4 text-small text-muted-foreground">{t("intro")}</p>
      <div className="lg:max-w-3xl">
        <MediaMessagesProvider>
          <SettingsForm
            organizerId={organizer.id}
            action={updateOrganizerProfileAction}
            cities={cities.map((entry) => ({ id: entry.id, label: localizedName(entry, locale) }))}
            labels={{
              ...fields,
              logo: t("logo"),
              save: t("save"),
              saving: t("saving"),
              saved: t("saved"),
            }}
            initial={{
              name: organizer.name,
              organizationType: organizer.organizationType,
              cityId: organizer.cityId,
              description: organizer.description,
              websiteUrl: organizer.websiteUrl,
              contactEmail: organizer.contactEmail,
              contactPhone: organizer.contactPhone,
              logoPublicId: organizer.logoPublicId,
            }}
          />
        </MediaMessagesProvider>
      </div>
    </>
  );
}
