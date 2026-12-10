import { ExternalLinkIcon } from "lucide-react";
import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";

import { MediaMessagesProvider } from "@/components/media/media-messages-provider";
import { buttonVariants } from "@/components/ui/button-variants";
import {
  requestOrganizerNameChangeAction,
  updateOrganizerProfileAction,
} from "@/features/organizers/actions";
import { getProfileFieldLabels } from "@/features/organizers/components/application-labels";
import { NameChangeSection } from "@/features/organizers/components/name-change-section";
import { SettingsForm } from "@/features/organizers/components/settings-form";
import { getOrganizerForUser, getOwnNameRequest } from "@/features/organizers/queries";
import { localizedName } from "@/features/taxonomy/lib/names";
import { listCities } from "@/features/taxonomy/queries";
import { ORGANIZER } from "@/lib/config";
import { Link } from "@/lib/i18n/navigation";
import { cn } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("organizerSettings");
  return { title: t("title") };
}

/** Public profile of the approved organizer (the layout sends anyone else to their request). */
export default async function OrganizerSettingsPage() {
  const organizer = await getOrganizerForUser();
  if (organizer?.status !== "approved") return null;
  const locale = await getLocale();
  const t = await getTranslations("organizerSettings");
  const tPage = await getTranslations("organizerPage");
  const [fields, cities, nameRequest] = await Promise.all([
    getProfileFieldLabels(),
    listCities(),
    getOwnNameRequest(),
  ]);
  return (
    <>
      <header className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex min-w-0 flex-col gap-1">
          <h1 className="font-display text-h1">{t("title")}</h1>
          <p className="text-small text-muted-foreground">{t("intro")}</p>
        </div>
        {/* A new tab: the settings (and any unsaved change) stay open. */}
        <Link
          href={{ pathname: "/organizers/[slug]", params: { slug: organizer.slug } }}
          target="_blank"
          rel="noopener"
          className={cn(buttonVariants({ variant: "secondary" }), "self-start sm:self-auto")}
        >
          <ExternalLinkIcon aria-hidden className="rtl:-scale-x-100" />
          {t("publicPage")}
          <span className="sr-only"> {t("publicPageNewTab")}</span>
        </Link>
      </header>
      <MediaMessagesProvider>
        <SettingsForm
          organizerId={organizer.id}
          action={updateOrganizerProfileAction}
          cities={cities.map((entry) => ({ id: entry.id, label: localizedName(entry, locale) }))}
          labels={{
            ...fields,
            contactHint: t("contactHint"),
            logo: t("logo"),
            save: t("save"),
            saving: t("saving"),
            saved: t("saved"),
            unsaved: t("unsaved"),
            reset: t("reset"),
            groups: {
              identity: t("groups.identity"),
              presentation: t("groups.presentation"),
              contact: t("groups.contact"),
            },
            preview: {
              title: t("preview"),
              hint: t("previewHint"),
              verified: tPage("verified"),
              website: tPage("website"),
              contact: tPage("contact"),
              call: tPage("call"),
            },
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
          nameSection={
            <NameChangeSection
              organizerId={organizer.id}
              name={organizer.name}
              request={
                nameRequest && nameRequest.status !== "approved"
                  ? {
                      name: nameRequest.name,
                      status: nameRequest.status,
                      decisionReason: nameRequest.decisionReason,
                    }
                  : null
              }
              action={requestOrganizerNameChangeAction}
              labels={{
                title: t("verifiedName"),
                hint: t("verifiedNameHint"),
                request: t("requestNameChange"),
                newName: t("newName"),
                reason: t("nameReason"),
                reasonHint: t("nameReasonHint"),
                send: t("sendNameRequest"),
                sending: t("sendingNameRequest"),
                cancel: t("cancelNameRequest"),
                pending: t("namePending", { name: "{name}" }),
                sent: t("nameRequestSent", { hours: ORGANIZER.reviewHours }),
                refused: t("nameRefused", { name: "{name}", reason: "{reason}" }),
              }}
            />
          }
        />
      </MediaMessagesProvider>
    </>
  );
}
