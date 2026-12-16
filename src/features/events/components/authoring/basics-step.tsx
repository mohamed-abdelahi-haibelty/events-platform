"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { FormField } from "@/components/forms/form-field";
import { FormSelect } from "@/components/form-select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { EVENT_AUTHORING, LOCALES, type Locale } from "@/lib/config";
import type { SafeAction } from "@/lib/safe-action";

import { basicsStepSchema } from "../../schemas";
import { StepForm } from "./step-form";

type Text = { title: string; summary: string; description: string };
export type Option = { id: string; label: string };

/**
 * The event's text in the language it is written in (translations come in step 4),
 * its type and domain. The language is shown and can be corrected: the text then
 * becomes that language's.
 */
export function BasicsSection({
  eventId,
  action,
  initial,
  domains,
  types,
  languages,
  languageNames,
}: {
  eventId: string;
  action: SafeAction<{ eventId: string; savedAt: string }>;
  initial: {
    contentLocale: Locale;
    text: Text;
    domainId: string | null;
    eventTypeId: string | null;
  };
  domains: Option[];
  types: Option[];
  /** Language names, each in its own language. */
  languages: Record<Locale, string>;
  /** Language names in the reader's language, for a sentence. */
  languageNames: Record<Locale, string>;
}) {
  const t = useTranslations("eventEditor.basics");
  const [main, setMain] = useState(initial.contentLocale);
  const [choosing, setChoosing] = useState(false);
  const name = (field: keyof Text) => `translations.${main}.${field}`;
  const dir = main === "ar" ? "rtl" : "ltr";
  return (
    <StepForm
      step="basics"
      eventId={eventId}
      schema={basicsStepSchema}
      action={action}
      title={t("sectionTitle")}
    >
      {(form) => (
        <>
          <FormField form={form} name={name("title")} label={t("title")} hint={t("titleHint")}>
            <Input
              {...form.controlProps(name("title"))}
              lang={main}
              dir={dir}
              defaultValue={initial.text.title}
              placeholder={t("titleExample")}
              maxLength={EVENT_AUTHORING.titleMaxLength}
            />
          </FormField>
          <FormField
            form={form}
            name={name("summary")}
            label={t("summary")}
            hint={t("summaryHint")}
          >
            <Textarea
              {...form.controlProps(name("summary"))}
              lang={main}
              dir={dir}
              defaultValue={initial.text.summary}
              placeholder={t("summaryExample")}
              maxLength={EVENT_AUTHORING.summaryMaxLength}
            />
          </FormField>
          <FormField
            form={form}
            name={name("description")}
            label={t("description")}
            hint={t("descriptionHint")}
          >
            <Textarea
              {...form.controlProps(name("description"))}
              lang={main}
              dir={dir}
              defaultValue={initial.text.description}
              placeholder={t("descriptionExample")}
              maxLength={EVENT_AUTHORING.descriptionMaxLength}
              className="min-h-40"
            />
          </FormField>
          <div className="grid gap-4 lg:grid-cols-2">
            <FormField form={form} name="eventTypeId" label={t("type")} hint={t("typeHint")}>
              <FormSelect
                control={form.controlProps("eventTypeId")}
                options={types.map((entry) => ({ value: entry.id, label: entry.label }))}
                defaultValue={initial.eventTypeId}
                placeholder={t("choose")}
                onValueChange={form.changed}
              />
            </FormField>
            <FormField form={form} name="domainId" label={t("domain")} hint={t("domainHint")}>
              <FormSelect
                control={form.controlProps("domainId")}
                options={domains.map((entry) => ({ value: entry.id, label: entry.label }))}
                defaultValue={initial.domainId}
                placeholder={t("choose")}
                onValueChange={form.changed}
              />
            </FormField>
          </div>
          {choosing ? (
            <FormField
              form={form}
              name="contentLocale"
              label={t("contentLocale")}
              hint={t("contentLocaleHint")}
            >
              <FormSelect
                control={form.controlProps("contentLocale")}
                options={LOCALES.map((locale) => ({
                  value: locale,
                  label: languages[locale],
                  lang: locale,
                }))}
                defaultValue={main}
                onValueChange={(value) => {
                  if (value === "fr" || value === "ar" || value === "en") setMain(value);
                  form.changed();
                }}
                required
              />
            </FormField>
          ) : (
            <p className="flex flex-wrap items-center gap-x-2 text-small text-muted-foreground">
              <input type="hidden" name="contentLocale" value={main} />
              {/* One span: the row's gap would otherwise split the sentence before its stop. */}
              <span>
                {t.rich("writtenIn", {
                  language: () => (
                    <span className="font-semibold text-foreground">{languageNames[main]}</span>
                  ),
                })}
              </span>
              <Button
                type="button"
                variant="ghost"
                className="px-2 underline underline-offset-4"
                onClick={() => setChoosing(true)}
              >
                {t("changeLanguage")}
              </Button>
            </p>
          )}
        </>
      )}
    </StepForm>
  );
}
