"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { FormField } from "@/components/forms/form-field";
import { FormSelect } from "@/components/form-select";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { EVENT_AUTHORING, LOCALES, type Locale } from "@/lib/config";
import type { SafeAction } from "@/lib/safe-action";

import { basicsStepSchema } from "../../schemas";
import { StepForm } from "./step-form";

type Text = { title: string; summary: string; description: string };
export type Option = { id: string; label: string };

/** Step 1: the text in the content language, optional translations, domain and type. */
export function BasicsStep({
  eventId,
  autosave,
  action,
  initial,
  domains,
  types,
  languages,
}: {
  eventId: string;
  autosave: boolean;
  action: SafeAction<{ eventId: string; savedAt: string }>;
  initial: {
    contentLocale: Locale;
    translations: Record<Locale, Text>;
    domainId: string | null;
    eventTypeId: string | null;
  };
  domains: Option[];
  types: Option[];
  /** Language names, each in its own language. */
  languages: Record<Locale, string>;
}) {
  const t = useTranslations("eventEditor.basics");
  const [main, setMain] = useState(initial.contentLocale);
  const ordered = [main, ...LOCALES.filter((locale) => locale !== main)];
  return (
    <StepForm
      step="basics"
      eventId={eventId}
      autosave={autosave}
      schema={basicsStepSchema}
      action={action}
    >
      {(form) => (
        <>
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
              defaultValue={initial.contentLocale}
              onValueChange={(value) => {
                if (value === "fr" || value === "ar" || value === "en") setMain(value);
                form.changed();
              }}
              required
            />
          </FormField>
          <Tabs defaultValue={initial.contentLocale}>
            <TabsList aria-label={t("languages")}>
              {ordered.map((locale) => (
                <TabsTrigger key={locale} value={locale}>
                  <span lang={locale}>{languages[locale]}</span>
                  {locale === main ? <span className="sr-only">{t("main")}</span> : null}
                  {form.fieldError(`translations.${locale}.title`) ? (
                    <span className="text-destructive">
                      <span aria-hidden>•</span>
                      <span className="sr-only">{t("tabError")}</span>
                    </span>
                  ) : null}
                </TabsTrigger>
              ))}
            </TabsList>
            {LOCALES.map((locale) => {
              const text = initial.translations[locale];
              const name = (field: keyof Text) => `translations.${locale}.${field}`;
              const dir = locale === "ar" ? "rtl" : "ltr";
              return (
                <TabsContent
                  key={locale}
                  value={locale}
                  keepMounted
                  className="mt-3 flex flex-col gap-4"
                >
                  {locale === main ? null : (
                    <p className="text-small text-muted-foreground">{t("translationHint")}</p>
                  )}
                  <FormField form={form} name={name("title")} label={t("title")}>
                    <Input
                      {...form.controlProps(name("title"))}
                      lang={locale}
                      dir={dir}
                      defaultValue={text.title}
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
                      lang={locale}
                      dir={dir}
                      defaultValue={text.summary}
                      maxLength={EVENT_AUTHORING.summaryMaxLength}
                    />
                  </FormField>
                  <FormField form={form} name={name("description")} label={t("description")}>
                    <Textarea
                      {...form.controlProps(name("description"))}
                      lang={locale}
                      dir={dir}
                      defaultValue={text.description}
                      maxLength={EVENT_AUTHORING.descriptionMaxLength}
                      className="min-h-40"
                    />
                  </FormField>
                </TabsContent>
              );
            })}
          </Tabs>
          <div className="grid gap-4 lg:grid-cols-2">
            <FormField form={form} name="domainId" label={t("domain")}>
              <FormSelect
                control={form.controlProps("domainId")}
                options={domains.map((entry) => ({ value: entry.id, label: entry.label }))}
                defaultValue={initial.domainId}
                placeholder={t("choose")}
                onValueChange={form.changed}
              />
            </FormField>
            <FormField form={form} name="eventTypeId" label={t("type")}>
              <FormSelect
                control={form.controlProps("eventTypeId")}
                options={types.map((entry) => ({ value: entry.id, label: entry.label }))}
                defaultValue={initial.eventTypeId}
                placeholder={t("choose")}
                onValueChange={form.changed}
              />
            </FormField>
          </div>
        </>
      )}
    </StepForm>
  );
}
