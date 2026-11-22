import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { AutomaticPushOffer } from "@/features/notifications/components/automatic-push-offer";
import { PageHeader } from "@/components/page-header";
import { OrganizerStatusPanel } from "@/features/organizers/components/organizer-status";
import { getOrganizerForUser } from "@/features/organizers/queries";
import { AccountNavigation } from "@/features/profile/components/account-navigation";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("navigation");
  return { title: t("organizerLabel") };
}

/** The applicant's view of their organizer application, always current. */
export default async function OrganizerApplicationStatusPage() {
  const organizer = await getOrganizerForUser();
  const t = await getTranslations("navigation");
  return (
    <>
      <PageHeader title={t("organizerLabel")} />
      <AccountNavigation />
      {organizer?.status === "pending" ? (
        <AutomaticPushOffer source="organizer_application" milestoneId={organizer.id} />
      ) : null}
      <div className="mt-4 max-w-2xl">
        <OrganizerStatusPanel organizer={organizer} />
      </div>
    </>
  );
}
