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
import { cn } from "@/lib/utils";
import { z } from "zod";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("organizerApplication");
  return { title: t("title"), robots: { index: false, follow: false } };
}

/** `?claim=<event slug>`: the application was started from a claim, which comes next. */
const claimSchema = z.object({
  claim: z.string().trim().min(1).max(200).optional().catch(undefined),
});

/**
 * Apply to become an organizer, or edit and resubmit a rejected application. Anyone
 * with an application in another state is sent to its request page, an approved
 * organizer to their events (or either back to the claim they started from).
 */
export default async function BecomeOrganizerPage({
  searchParams,
}: PageProps<"/[locale]/become-organizer">) {
  const locale = await getLocale();
  const { claim } = claimSchema.parse(await searchParams);
  const destination = claim
    ? getPathname({ locale, href: { pathname: "/claim", query: { event: claim } } })
    : getPathname({ locale, href: "/profile/organizer" });
  // Enter the private request before reading reference data; builds have no user database.
  await requireCompletedProfile(
    getPathname({
      locale,
      href: { pathname: "/become-organizer", query: claim ? { claim } : {} },
    }),
    locale,
  );
  const organizer = await getOrganizerForUser();
  // An approved organizer goes straight to their events, anyone else to their request.
  if (organizer && organizer.status !== "rejected")
    redirect({
      locale,
      href: claim
        ? { pathname: "/claim", query: { event: claim } }
        : organizer.status === "approved"
          ? "/organizer/events"
          : "/profile/organizer",
    });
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
          {/* Wide screens (design): where this form sits in the application. */}
          <ol
            aria-label={t("steps.label")}
            className="hidden flex-col gap-3 rounded-lg bg-card p-5 lg:flex"
          >
            {(
              [
                [t("steps.account"), t("steps.accountHint"), "done"],
                [t("steps.organization"), t("steps.organizationHint"), "current"],
                [t("steps.review"), t("steps.reviewHint"), "next"],
              ] as const
            ).map(([title, hint, state], index) => (
              <li
                key={state}
                aria-current={state === "current" ? "step" : undefined}
                className="flex items-center gap-3"
              >
                <span
                  aria-hidden
                  className={cn(
                    "flex size-8 shrink-0 items-center justify-center rounded-sm font-display text-base font-extrabold",
                    state === "next" ? "bg-muted" : "bg-primary text-brand-lime",
                  )}
                >
                  {index + 1}
                </span>
                <span className="flex flex-col">
                  <span className="text-small font-bold">{title}</span>
                  <span className="text-caption text-muted-foreground">{hint}</span>
                </span>
              </li>
            ))}
          </ol>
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
            destination={destination}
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
