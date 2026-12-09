import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { PageHeader } from "@/components/page-header";
import { saveEventDraftAction } from "@/features/events/actions";
import { CreateEventForm } from "@/features/events/components/authoring/create-event-form";
import { EditorAreaProvider } from "@/features/events/components/authoring/editor-area";
import { EditorMessagesProvider } from "@/features/events/components/authoring/editor-messages-provider";
import { getSourceLabels } from "@/features/events/components/seeded/seeded-labels";
import type { Locale } from "@/lib/config";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("seededEvents.new");
  return { title: t("title") };
}

/** An administrator adds an event with no registered organizer: name, dates and source. */
export default async function AdminCreateEventPage() {
  const t = await getTranslations("seededEvents.new");
  const sourceLabels = await getSourceLabels();
  const tLanguages = await getTranslations("languageSwitcher");
  const languages: Record<Locale, string> = {
    fr: tLanguages("fr.name"),
    ar: tLanguages("ar.name"),
    en: tLanguages("en.name"),
  };
  return (
    <div className="flex flex-col gap-3 lg:max-w-3xl">
      <PageHeader title={t("title")} />
      <p className="rounded-md bg-brand-peach p-4 text-small font-medium">{t("note")}</p>
      <EditorMessagesProvider>
        <EditorAreaProvider area="admin">
          <CreateEventForm
            organizerId={null}
            languages={languages}
            sourceLabels={sourceLabels}
            action={saveEventDraftAction}
          />
        </EditorAreaProvider>
      </EditorMessagesProvider>
    </div>
  );
}
