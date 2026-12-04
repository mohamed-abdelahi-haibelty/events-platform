import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";

import { PageHeader } from "@/components/page-header";
import { saveEventDraftAction } from "@/features/events/actions";
import { CreateEventForm } from "@/features/events/components/authoring/create-event-form";
import { EditorMessagesProvider } from "@/features/events/components/authoring/editor-messages-provider";
import { getOrganizerForUser } from "@/features/organizers/queries";
import { DEFAULT_TIME_ZONE, type Locale } from "@/lib/config";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("navigation");
  return { title: t("create") };
}

/** A new event: language, title and dates create the draft; the editor does the rest. */
export default async function CreateEventPage() {
  const organizer = await getOrganizerForUser();
  if (organizer?.status !== "approved") return null;
  const locale = (await getLocale()) as Locale;
  const t = await getTranslations("eventEditor");
  const tLanguages = await getTranslations("languageSwitcher");
  return (
    // Wide screens (design): the form beside a column with the free-publication note.
    <div className="flex flex-col gap-3 lg:max-w-3xl xl:grid xl:max-w-none xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] xl:items-start">
      <PageHeader title={t("newTitle")} className="xl:col-span-2" />
      <p className="rounded-md bg-brand-peach p-4 text-small font-medium xl:col-start-2 xl:row-start-2 xl:rounded-lg xl:p-4.5">
        {t("freeNote")}
      </p>
      <EditorMessagesProvider>
        <CreateEventForm
          organizerId={organizer.id}
          action={saveEventDraftAction}
          defaults={{ contentLocale: locale, timezone: DEFAULT_TIME_ZONE }}
          timezones={Intl.supportedValuesOf("timeZone")}
          languages={{
            fr: tLanguages("fr.name"),
            ar: tLanguages("ar.name"),
            en: tLanguages("en.name"),
          }}
        />
      </EditorMessagesProvider>
    </div>
  );
}
