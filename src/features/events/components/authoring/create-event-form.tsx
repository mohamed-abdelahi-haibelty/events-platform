"use client";

import { ArrowRightIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useState } from "react";

import { FormAlert } from "@/components/forms/form-alert";
import { FormField } from "@/components/forms/form-field";
import { useActionForm } from "@/components/forms/use-action-form";
import { Button } from "@/components/ui/button";
import { buttonVariants } from "@/components/ui/button-variants";
import { Input } from "@/components/ui/input";
import { DEFAULT_TIME_ZONE, EVENT_AUTHORING, type Locale } from "@/lib/config";
import { Link, useRouter } from "@/lib/i18n/navigation";
import type { SafeAction } from "@/lib/safe-action";
import { cn } from "@/lib/utils";

import { guessContentLocale } from "../../lib/content-locale";
import { createEventSchema, createSeededEventSchema } from "../../schemas";
import { SourceFields, type SourceLabels } from "../seeded/source-fields";
import { useEditorHref, useEditorListHref } from "./editor-area";
import { EventDateFields } from "./event-dates";
import type { StepFormApi } from "./step-form";

/**
 * A new event starts with its name and when it takes place; everything else comes in
 * the four steps that follow. The language of the text is guessed from the name (and
 * said under it) and the times are Nouakchott's (both can be changed later). An administrator's event
 * without organizer (`organizerId` null) also needs its source.
 */
export function CreateEventForm({
  organizerId,
  languages,
  sourceLabels,
  action,
}: {
  organizerId: string | null;
  /** Language names, to say which language the name was taken to be in. */
  languages: Record<Locale, string>;
  sourceLabels?: SourceLabels;
  action: SafeAction<{ eventId: string; savedAt: string }>;
}) {
  const t = useTranslations("eventEditor");
  const locale = useLocale() as Locale;
  const router = useRouter();
  const href = useEditorHref();
  const listHref = useEditorListHref();
  const [title, setTitle] = useState("");
  const contentLocale = guessContentLocale(title, locale);
  // A name typed before hydration (slow connection) still sets the guess.
  const readTyped = useCallback((input: HTMLInputElement | null) => {
    if (input?.value) setTitle(input.value);
  }, []);
  const form = useActionForm({
    schema: organizerId ? createEventSchema : createSeededEventSchema,
    action,
    onSuccess: ({ eventId }) => router.push(href(eventId, "basics")),
  });
  const fields: StepFormApi = {
    controlProps: form.controlProps,
    labelProps: form.labelProps,
    errorProps: form.errorProps,
    fieldError: form.fieldError,
    // A time or switch updates its hidden input on render: check once it has.
    changed: () => setTimeout(form.clearFixedErrors),
  };
  return (
    <form
      {...form.formProps}
      onChange={() => setTimeout(form.clearFixedErrors)}
      className="flex flex-col gap-4 rounded-lg bg-card p-4 lg:p-6 xl:col-start-1 xl:row-start-2"
    >
      {organizerId ? (
        <>
          <input type="hidden" name="step" value="create" />
          <input type="hidden" name="organizerId" value={organizerId} />
        </>
      ) : (
        <input type="hidden" name="step" value="create_seeded" />
      )}
      <input type="hidden" name="contentLocale" value={contentLocale} />
      <input type="hidden" name="timezone" value={DEFAULT_TIME_ZONE} />
      <FormField form={form} name="title" label={t("basics.title")} hint={t("basics.titleHint")}>
        <Input
          {...form.controlProps("title")}
          ref={readTyped}
          dir="auto"
          placeholder={t("basics.titleExample")}
          maxLength={EVENT_AUTHORING.titleMaxLength}
          onChange={(event) => setTitle(event.target.value)}
          required
        />
      </FormField>
      {/* The guess is said once there is a name to guess from; step 1 can change it. */}
      <p aria-live="polite" className="-mt-2 text-small text-muted-foreground empty:hidden">
        {title.trim() ? t("languageGuess", { language: languages[contentLocale] }) : null}
      </p>
      <EventDateFields
        form={fields}
        initial={{ startDate: "", startTime: "", endDate: "", endTime: "" }}
        guide={{ timezone: DEFAULT_TIME_ZONE }}
      />
      {sourceLabels ? (
        <SourceFields
          form={form}
          labels={sourceLabels}
          initial={{ sourceLabel: "", sourceUrl: "", organizerName: "", organizerWebsiteUrl: "" }}
        />
      ) : null}
      <FormAlert message={form.formError} />
      {/* Phones: the main button first, full width; wider: "Annuler" before it, at the end. */}
      <div className="flex flex-col gap-2 lg:flex-row-reverse lg:items-center lg:self-end">
        <Button {...form.submitProps} width="full" className="lg:w-auto">
          {form.pending ? t("creating") : t("start")}
          <ArrowRightIcon aria-hidden className="rtl:-scale-x-100" />
        </Button>
        <Link
          href={listHref}
          // While the draft is being created, leaving could still leave it behind.
          aria-disabled={form.pending || undefined}
          data-disabled={form.pending || undefined}
          tabIndex={form.pending ? -1 : undefined}
          className={cn(buttonVariants({ variant: "ghost" }), "w-full lg:w-auto")}
        >
          {t("cancelNew")}
        </Link>
      </div>
    </form>
  );
}
