"use client";

import { ArrowRightIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import { FormAlert } from "@/components/forms/form-alert";
import { FormField } from "@/components/forms/form-field";
import { useActionForm } from "@/components/forms/use-action-form";
import { FormSelect } from "@/components/form-select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EVENT_AUTHORING, LOCALES, type Locale } from "@/lib/config";
import { useRouter } from "@/lib/i18n/navigation";
import type { SafeAction } from "@/lib/safe-action";

import { createEventSchema, createSeededEventSchema } from "../../schemas";
import { SourceFields, type SourceLabels } from "../seeded/source-fields";
import { useEditorHref } from "./editor-area";
import { DateTimeField } from "./editor-fields";
import type { StepFormApi } from "./step-form";

/**
 * A new event starts with what every event needs: its language, title and dates. The
 * draft exists from then on, and the editor saves each later step automatically. An
 * administrator's event without organizer (`organizerId` null) also needs its source.
 */
export function CreateEventForm({
  organizerId,
  sourceLabels,
  action,
  defaults,
  timezones,
  languages,
}: {
  organizerId: string | null;
  sourceLabels?: SourceLabels;
  action: SafeAction<{ eventId: string; savedAt: string }>;
  defaults: { contentLocale: Locale; timezone: string };
  timezones: string[];
  languages: Record<Locale, string>;
}) {
  const t = useTranslations("eventEditor");
  const router = useRouter();
  const href = useEditorHref();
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
    changed: () => undefined,
  };
  return (
    <form
      {...form.formProps}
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
      <FormField
        form={form}
        name="contentLocale"
        label={t("basics.contentLocale")}
        hint={t("basics.contentLocaleHint")}
      >
        <FormSelect
          control={form.controlProps("contentLocale")}
          options={LOCALES.map((locale) => ({
            value: locale,
            label: languages[locale],
            lang: locale,
          }))}
          defaultValue={defaults.contentLocale}
          required
        />
      </FormField>
      <FormField form={form} name="title" label={t("basics.title")}>
        <Input
          {...form.controlProps("title")}
          maxLength={EVENT_AUTHORING.titleMaxLength}
          required
        />
      </FormField>
      <div className="grid gap-4 lg:grid-cols-2">
        <DateTimeField
          form={fields}
          dateName="startDate"
          timeName="startTime"
          label={t("schedule.start")}
          date=""
          time=""
        />
        <DateTimeField
          form={fields}
          dateName="endDate"
          timeName="endTime"
          label={t("schedule.end")}
          date=""
          time=""
        />
      </div>
      <FormField
        form={form}
        name="timezone"
        label={t("schedule.timezone")}
        hint={t("schedule.timezoneHint")}
      >
        <FormSelect
          control={form.controlProps("timezone")}
          options={timezones.map((zone) => ({ value: zone, label: zone.replaceAll("_", " ") }))}
          defaultValue={defaults.timezone}
          required
        />
      </FormField>
      {sourceLabels ? (
        <SourceFields
          form={form}
          labels={sourceLabels}
          initial={{ sourceLabel: "", sourceUrl: "", organizerName: "", organizerWebsiteUrl: "" }}
        />
      ) : null}
      <FormAlert message={form.formError} />
      <Button {...form.submitProps} width="full" className="lg:w-auto lg:self-end">
        {form.pending ? t("creating") : t("createDraft")}
        <ArrowRightIcon aria-hidden className="rtl:-scale-x-100" />
      </Button>
    </form>
  );
}
