import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";

import { listSuspendedOrganizerCheckInEvents } from "@/features/checkin/queries";
import { AutomaticPushOffer } from "@/features/notifications/components/automatic-push-offer";
import { getProfileFieldLabels } from "@/features/organizers/components/application-labels";
import {
  OrganizerRequestPanel,
  type OrganizerRequestSummary,
} from "@/features/organizers/components/organizer-status";
import { getOrganizerForUser, listOwnApplicationDocuments } from "@/features/organizers/queries";
import { localizedName } from "@/features/taxonomy/lib/names";
import { listCities } from "@/features/taxonomy/queries";
import type { Locale } from "@/lib/config";
import { serverEnv } from "@/lib/env";
import { Link, redirect } from "@/lib/i18n/navigation";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("organizerStatus");
  return { title: t("pageTitle"), robots: { index: false, follow: false } };
}

/**
 * "Ma demande organisateur": a page of its own (no settings tabs). Nobody else's
 * request is ever read here; without one, the person is sent to the application, and
 * an approved organizer goes straight to their events.
 */
export default async function OrganizerRequestPage() {
  const organizer = await getOrganizerForUser();
  const locale = (await getLocale()) as Locale;
  if (!organizer) return redirect({ locale, href: "/become-organizer" });
  if (organizer.status === "approved") return redirect({ locale, href: "/organizer/events" });
  // The clock is read after the session (request-time rendering).
  const now = new Date();
  const contactEmail = serverEnv.AGENCY_CONTACT_EMAIL ?? null;
  const view = {
    name: organizer.name,
    status: organizer.status,
    decisionReason: organizer.decisionReason,
    updatedAt: organizer.updatedAt,
  };

  let summary: OrganizerRequestSummary | null = null;
  if (organizer.status === "pending") {
    const [labels, cities, documents] = await Promise.all([
      getProfileFieldLabels(),
      listCities(),
      listOwnApplicationDocuments(),
    ]);
    const city = cities.find((entry) => entry.id === organizer.cityId);
    summary = {
      labels,
      typeLabel: organizer.organizationType ? labels.types[organizer.organizationType] : null,
      cityLabel: city ? localizedName(city, locale) : null,
      description: organizer.description,
      websiteUrl: organizer.websiteUrl,
      contactEmail: organizer.contactEmail,
      contactPhone: organizer.contactPhone,
      documentCount: documents.length,
    };
  }

  const checkInEvents =
    organizer.status === "suspended" ? await listSuspendedOrganizerCheckInEvents(locale) : [];
  const t = await getTranslations("organizerStatus");

  return (
    <>
      {organizer.status === "pending" ? (
        <AutomaticPushOffer source="organizer_application" milestoneId={organizer.id} />
      ) : null}
      <OrganizerRequestPanel
        organizer={view}
        now={now}
        contactEmail={contactEmail}
        summary={summary}
        checkIn={
          checkInEvents.length ? (
            <section className="flex flex-col gap-1">
              <h2 className="text-small font-bold">{t("suspended.checkIn")}</h2>
              <ul>
                {checkInEvents.map((event) => (
                  <li key={event.id}>
                    <Link
                      className="inline-flex min-h-11 items-center text-small font-semibold underline"
                      href={{
                        pathname: "/organizer/events/[id]/check-in",
                        params: { id: event.id },
                      }}
                      dir="auto"
                    >
                      {event.title}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ) : null
        }
      />
    </>
  );
}
