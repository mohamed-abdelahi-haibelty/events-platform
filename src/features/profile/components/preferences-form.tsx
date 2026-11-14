"use client";
import { useLocale } from "next-intl";
import { useState } from "react";
import { FormAlert } from "@/components/forms/form-alert";
import { useActionForm } from "@/components/forms/use-action-form";
import { Button } from "@/components/ui/button";
import { fieldControlClasses } from "@/components/ui/input";
import { getPathname } from "@/lib/i18n/navigation";
import { LOCALES, type Locale } from "@/lib/config";
import { savePreferencesAction } from "../actions";
import { preferencesSchema } from "../schemas";

export function PreferencesForm({
  initial,
  labels,
  languages,
}: {
  initial: { locale: Locale; remindersEnabled: boolean };
  labels: {
    language: string;
    reminders: string;
    remindersHint: string;
    save: string;
    saving: string;
    saved: string;
  };
  languages: Record<Locale, string>;
}) {
  const locale = useLocale();
  const [saved, setSaved] = useState(false);
  const form = useActionForm({
    schema: preferencesSchema,
    action: savePreferencesAction,
    onSuccess: (data) => {
      setSaved(true);
      if (data.locale !== locale)
        window.location.assign(getPathname({ locale: data.locale, href: "/profile/preferences" }));
    },
  });
  return (
    <form {...form.formProps} className="flex flex-col gap-5 rounded-md bg-card p-4 lg:p-6">
      <div>
        <label {...form.labelProps("locale")} className="mb-2 block text-small font-semibold">
          {labels.language}
        </label>
        <select
          {...form.controlProps("locale")}
          className={`${fieldControlClasses} h-12`}
          defaultValue={initial.locale}
        >
          {LOCALES.map((locale) => (
            <option key={locale} value={locale} lang={locale}>
              {languages[locale]}
            </option>
          ))}
        </select>
        <p {...form.errorProps("locale")} className="text-small text-destructive">
          {form.fieldError("locale")}
        </p>
      </div>
      <div>
        <label className="flex min-h-11 items-center gap-3 text-small font-semibold">
          <input
            {...form.controlProps("remindersEnabled")}
            type="checkbox"
            defaultChecked={initial.remindersEnabled}
            className="size-6 accent-success"
          />
          {labels.reminders}
        </label>
        <p className="text-small text-muted-foreground">{labels.remindersHint}</p>
      </div>
      <FormAlert message={form.formError} />
      <p role="status" className="text-small text-success empty:hidden">
        {saved ? labels.saved : null}
      </p>
      <Button {...form.submitProps}>{form.pending ? labels.saving : labels.save}</Button>
    </form>
  );
}
