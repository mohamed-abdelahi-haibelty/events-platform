"use client";

import { LanguagesIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { FormField } from "@/components/forms/form-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { EVENT_AUTHORING, type Locale } from "@/lib/config";
import { cn } from "@/lib/utils";
import type { SafeAction } from "@/lib/safe-action";

import { translationStepSchema } from "../../schemas";
import { ProgrammeFields, type ProgramValue } from "./programme-step";
import { StepForm } from "./step-form";

export type TranslationValue = {
  title: string;
  summary: string;
  description: string;
  targetAudience: string;
  program: ProgramValue[];
};

/** One optional language version: added on demand, removed by emptying it. */
function TranslationForm({
  eventId,
  action,
  locale,
  language,
  initial,
}: {
  eventId: string;
  action: SafeAction<{ eventId: string; savedAt: string }>;
  locale: Locale;
  language: string;
  initial: TranslationValue | null;
}) {
  const t = useTranslations("eventEditor.translations");
  const tBasics = useTranslations("eventEditor.basics");
  const [open, setOpen] = useState(initial !== null);
  const dir = locale === "ar" ? "rtl" : "ltr";
  return (
    <StepForm
      step="translation"
      sectionKey={`translation-${locale}`}
      eventId={eventId}
      schema={translationStepSchema}
      action={action}
      title={language}
      // Rows of one card (the section's): closed, the language and its button on one line.
      className={cn(
        "rounded-none bg-transparent p-0 lg:p-0",
        !open && "sm:flex-row sm:items-center sm:justify-between",
      )}
    >
      {(form) => (
        <>
          <input type="hidden" name="locale" value={locale} />
          {open ? (
            <div className="contents">
              <FormField form={form} name="title" label={tBasics("title")}>
                <Input
                  {...form.controlProps("title")}
                  lang={locale}
                  dir={dir}
                  defaultValue={initial?.title ?? ""}
                  maxLength={EVENT_AUTHORING.titleMaxLength}
                />
              </FormField>
              <FormField form={form} name="summary" label={tBasics("summary")}>
                <Textarea
                  {...form.controlProps("summary")}
                  lang={locale}
                  dir={dir}
                  defaultValue={initial?.summary ?? ""}
                  maxLength={EVENT_AUTHORING.summaryMaxLength}
                />
              </FormField>
              <FormField form={form} name="description" label={tBasics("description")}>
                <Textarea
                  {...form.controlProps("description")}
                  lang={locale}
                  dir={dir}
                  defaultValue={initial?.description ?? ""}
                  maxLength={EVENT_AUTHORING.descriptionMaxLength}
                  className="min-h-32"
                />
              </FormField>
              <ProgrammeFields
                form={form}
                locale={locale}
                prefix=""
                initial={{
                  program: initial?.program ?? [],
                  targetAudience: initial?.targetAudience ?? "",
                }}
              />
              <Button
                type="button"
                variant="ghost"
                className="self-start"
                onClick={() => {
                  setOpen(false);
                  form.changed();
                }}
              >
                <Trash2Icon aria-hidden />
                {t("remove", { language })}
              </Button>
            </div>
          ) : (
            <>
              <input type="hidden" name="title" value="" />
              <Button
                type="button"
                variant="secondary"
                className="self-start"
                onClick={() => setOpen(true)}
              >
                <PlusIcon aria-hidden />
                {t("add", { language })}
              </Button>
            </>
          )}
        </>
      )}
    </StepForm>
  );
}

/**
 * Step 4: the event in the other two languages, all in one place (title, text,
 * audience, programme). Both are optional; the page shows a reader the version in
 * their language when there is one.
 */
export function TranslationsSection({
  eventId,
  action,
  locales,
  languages,
  initial,
}: {
  eventId: string;
  action: SafeAction<{ eventId: string; savedAt: string }>;
  /** The languages other than the content language. */
  locales: Locale[];
  languages: Record<Locale, string>;
  initial: Partial<Record<Locale, TranslationValue>>;
}) {
  const t = useTranslations("eventEditor.translations");
  return (
    <section
      aria-labelledby={`${eventId}-translations`}
      className="flex flex-col gap-5 rounded-lg bg-card p-4 lg:p-6"
    >
      <div className="flex flex-col gap-1">
        <h2 id={`${eventId}-translations`} className="flex items-center gap-2 font-display text-h3">
          <LanguagesIcon aria-hidden className="size-5" />
          {t("title")}
        </h2>
        <p className="text-small text-muted-foreground">{t("intro")}</p>
      </div>
      {locales.map((locale) => (
        <div key={locale} className="border-t border-border pt-5">
          <TranslationForm
            eventId={eventId}
            action={action}
            locale={locale}
            language={languages[locale]}
            initial={initial[locale] ?? null}
          />
        </div>
      ))}
    </section>
  );
}
