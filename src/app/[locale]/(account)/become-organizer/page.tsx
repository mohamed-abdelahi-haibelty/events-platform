import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";

import { Logo } from "@/components/logo";
import { MediaMessagesProvider } from "@/components/media/media-messages-provider";
import { submitOrganizerApplicationAction } from "@/features/organizers/actions";
import { ApplicationForm } from "@/features/organizers/components/application-form";
import {
  getApplicationLabels,
  getAttachedDocumentNames,
} from "@/features/organizers/components/application-labels";
import { getOrganizerForUser, listOwnApplicationDocuments } from "@/features/organizers/queries";
import { requireCompletedProfile } from "@/features/profile/queries";
import { localizedName } from "@/features/taxonomy/lib/names";
import { listCities } from "@/features/taxonomy/queries";
import { TURNSTILE_TEST_SITE_KEY } from "@/lib/auth/turnstile";
import { publicEnv, serverEnv } from "@/lib/env";
import { getPathname, redirect } from "@/lib/i18n/navigation";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("organizerApplication");
  return { title: t("title"), robots: { index: false, follow: false } };
}

/**
 * Apply to become an organizer, or edit and resubmit a rejected application. Anyone
 * with an application in another state is sent to its status page.
 */
export default async function BecomeOrganizerPage() {
  const locale = await getLocale();
  // Enter the private request before reading reference data; builds have no user database.
  await requireCompletedProfile(getPathname({ locale, href: "/become-organizer" }), locale);
  const organizer = await getOrganizerForUser();
  if (organizer && organizer.status !== "rejected")
    redirect({ locale, href: "/profile/organizer" });
  const t = await getTranslations("organizerApplication");
  const [labels, cities, attached] = await Promise.all([
    getApplicationLabels(),
    listCities(),
    organizer ? listOwnApplicationDocuments() : Promise.resolve([]),
  ]);
  const siteKey =
    publicEnv.NEXT_PUBLIC_TURNSTILE_SITE_KEY ??
    (serverEnv.APP_ENV === "production" ? "" : TURNSTILE_TEST_SITE_KEY);
  return (
    <div className="flex flex-col gap-4">
      <h1 className="font-display text-h1">{t("title")}</h1>
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        <aside className="flex flex-col gap-4">
          <div className="flex items-start gap-3 rounded-lg bg-brand-peach p-4 lg:flex-col lg:bg-brand-green lg:p-6 lg:text-success-foreground">
            <Logo size={40} />
            <div className="flex flex-col gap-1">
              <h2 className="hidden font-display text-h2 lg:block">{t("pitchTitle")}</h2>
              <p className="text-small">{t("pitch")}</p>
            </div>
          </div>
          {organizer?.decisionReason ? (
            <div role="note" className="rounded-lg bg-card p-4">
              <h2 className="text-small font-bold">{t("rejectedTitle")}</h2>
              <p className="mt-1 text-small">{organizer.decisionReason}</p>
            </div>
          ) : null}
        </aside>
        <MediaMessagesProvider>
          <ApplicationForm
            labels={labels}
            siteKey={siteKey}
            action={submitOrganizerApplicationAction}
            destination={getPathname({ locale, href: "/profile/organizer" })}
            cities={cities.map((entry) => ({ id: entry.id, label: localizedName(entry, locale) }))}
            initial={
              organizer
                ? {
                    name: organizer.name,
                    organizationType: organizer.organizationType,
                    cityId: organizer.cityId,
                    description: organizer.description,
                    websiteUrl: organizer.websiteUrl,
                    contactEmail: organizer.contactEmail,
                    contactPhone: organizer.contactPhone,
                    logoPublicId: organizer.logoPublicId,
                    documents: await getAttachedDocumentNames(attached),
                  }
                : null
            }
          />
        </MediaMessagesProvider>
      </div>
    </div>
  );
}
