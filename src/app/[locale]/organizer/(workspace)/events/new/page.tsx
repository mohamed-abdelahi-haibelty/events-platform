import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { PageHeader } from "@/components/page-header";
import { saveEventDraftAction } from "@/features/events/actions";
import { CreateEventForm } from "@/features/events/components/authoring/create-event-form";
import { EditorMessagesProvider } from "@/features/events/components/authoring/editor-messages-provider";
import { UpcomingSteps } from "@/features/events/components/authoring/step-marker";
import { EDITOR_STEPS, type EditorStep, FILL_STEPS } from "@/features/events/lib/editor-steps";
import { getOrganizerForUser } from "@/features/organizers/queries";
import { EVENT_AUTHORING, type Locale } from "@/lib/config";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("navigation");
  return { title: t("create") };
}

/**
 * A new event: its name and dates create the draft; the four editor steps and the
 * review do the rest. The page says so before the organizer commits, with the steps
 * named as the editor names them and the time they take.
 */
export default async function CreateEventPage() {
  const organizer = await getOrganizerForUser();
  if (organizer?.status !== "approved") return null;
  const t = await getTranslations("eventEditor");
  const tLanguages = await getTranslations("languageSwitcher");
  const languages: Record<Locale, string> = {
    fr: tLanguages("fr.name"),
    ar: tLanguages("ar.name"),
    en: tLanguages("en.name"),
  };
  const stepLabels: Record<EditorStep, string> = {
    basics: t("steps.basics"),
    schedule: t("steps.schedule"),
    registration: t("steps.registration"),
    details: t("steps.details"),
    review: t("steps.review"),
  };
  const minutes = FILL_STEPS.reduce((sum, step) => sum + EVENT_AUTHORING.stepMinutes[step], 0);
  return (
    // Wide screens: the form beside a column with the steps ahead and the free note.
    <div className="flex flex-col gap-3 lg:max-w-3xl xl:grid xl:max-w-none xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] xl:items-start">
      <div className="flex flex-col gap-2 xl:col-span-2">
        <PageHeader title={t("newTitle")} />
        <p className="max-w-prose text-pretty text-muted-foreground">
          {t("newIntro", { steps: FILL_STEPS.length, minutes })}
        </p>
        {/* The step names in a row at lg; at xl they move to the side column. */}
        <ol
          aria-label={t("stepsLabel")}
          className="hidden flex-wrap gap-x-4 gap-y-1 text-small text-muted-foreground lg:flex xl:hidden"
        >
          {EDITOR_STEPS.map((step, index) => (
            <li key={step}>
              {step === "review"
                ? stepLabels.review
                : `${t("stepNumber", { index: index + 1 })} ${stepLabels[step]}`}
            </li>
          ))}
        </ol>
      </div>
      <EditorMessagesProvider>
        <CreateEventForm
          organizerId={organizer.id}
          languages={languages}
          action={saveEventDraftAction}
        />
        <div className="flex flex-col gap-3 xl:sticky xl:top-6 xl:col-start-2 xl:row-start-2">
          <section
            aria-labelledby="new-event-steps"
            className="hidden flex-col gap-2 rounded-lg bg-card p-5 xl:flex"
          >
            <h2 id="new-event-steps" className="font-display text-h3">
              {t("stepsLabel")}
            </h2>
            <UpcomingSteps minutes={EVENT_AUTHORING.stepMinutes} />
          </section>
          {/* Below xl a quiet line after the form; at xl the peach note under the steps. */}
          <p className="text-small text-pretty text-muted-foreground xl:rounded-lg xl:bg-brand-peach xl:p-4.5 xl:font-medium xl:text-foreground">
            {t("freeNote")}
          </p>
        </div>
      </EditorMessagesProvider>
    </div>
  );
}
