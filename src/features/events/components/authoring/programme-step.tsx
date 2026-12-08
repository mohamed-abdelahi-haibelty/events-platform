"use client";

import { ArrowDownIcon, ArrowUpIcon, CheckIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { FormField } from "@/components/forms/form-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { EVENT_AUTHORING, type Locale } from "@/lib/config";
import type { SafeAction } from "@/lib/safe-action";

import { AUDIENCE_SUGGESTIONS, hasAudience, toggleAudience } from "../../lib/audience";
import { programmeStepSchema } from "../../schemas";
import { TimeField } from "./editor-fields";
import { type StepFormApi, StepForm } from "./step-form";

export type ProgramValue = { time: string; title: string; speaker: string; description: string };
type Item = ProgramValue & { key: number };
let nextKey = 0;
const keyed = (item: ProgramValue): Item => ({ ...item, key: (nextKey += 1) });

/**
 * One language's ordered programme items and target audience, posted under `prefix`
 * (`translations.fr.` in the programme section, nothing in a translation's section).
 */
export function ProgrammeFields({
  form,
  locale,
  prefix,
  initial,
}: {
  form: StepFormApi;
  locale: Locale;
  prefix: string;
  initial: { program: ProgramValue[]; targetAudience: string };
}) {
  const t = useTranslations("eventEditor.programme");
  const [items, setItems] = useState(() => initial.program.map(keyed));
  const [audience, setAudience] = useState(initial.targetAudience);
  const dir = locale === "ar" ? "rtl" : "ltr";
  function update(next: Item[]) {
    setItems(next);
    form.changed();
  }
  function move(index: number, by: -1 | 1) {
    const next = [...items];
    const [item] = next.splice(index, 1);
    if (!item) return;
    next.splice(index + by, 0, item);
    update(next);
  }
  const audienceName = `${prefix}targetAudience`;
  return (
    <div className="flex flex-col gap-4">
      <fieldset className="flex min-w-0 flex-col gap-2">
        <legend className="mb-1.5 text-small font-semibold">{t("audience")}</legend>
        <ul className="flex flex-wrap gap-2" aria-label={t("audienceChips")}>
          {AUDIENCE_SUGGESTIONS[locale].map((entry) => {
            const chosen = hasAudience(audience, entry);
            return (
              <li key={entry}>
                <button
                  type="button"
                  lang={locale}
                  aria-pressed={chosen}
                  onClick={() => {
                    setAudience(toggleAudience(audience, entry, locale));
                    form.changed();
                  }}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-muted px-4 text-small font-semibold focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none aria-pressed:bg-brand-lime"
                >
                  {chosen ? (
                    <CheckIcon aria-hidden className="size-4" />
                  ) : (
                    <PlusIcon aria-hidden className="size-4" />
                  )}
                  {entry}
                </button>
              </li>
            );
          })}
        </ul>
        <FormField
          form={form}
          name={audienceName}
          label={t("audienceText")}
          hint={t("audienceHint")}
        >
          <Textarea
            {...form.controlProps(audienceName)}
            lang={locale}
            dir={dir}
            value={audience}
            onChange={(event) => setAudience(event.target.value)}
            maxLength={EVENT_AUTHORING.audienceMaxLength}
            className="min-h-20"
          />
        </FormField>
      </fieldset>

      <div className="flex flex-col gap-3">
        <p className="text-small font-semibold">{t("listTitle")}</p>
        {items.length ? null : <p className="text-small text-muted-foreground">{t("empty")}</p>}
        <ol className="flex flex-col gap-3">
          {items.map((item, index) => {
            const name = (field: keyof ProgramValue) => `${prefix}program.${index}.${field}`;
            return (
              <li
                key={item.key}
                className="flex flex-col gap-3 rounded-md border border-border p-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-small font-semibold">{t("item", { index: index + 1 })}</p>
                  <div className="flex gap-1">
                    <Button
                      type="button"
                      variant="icon"
                      aria-label={t("moveUp", { index: index + 1 })}
                      disabled={index === 0}
                      onClick={() => move(index, -1)}
                    >
                      <ArrowUpIcon aria-hidden />
                    </Button>
                    <Button
                      type="button"
                      variant="icon"
                      aria-label={t("moveDown", { index: index + 1 })}
                      disabled={index === items.length - 1}
                      onClick={() => move(index, 1)}
                    >
                      <ArrowDownIcon aria-hidden />
                    </Button>
                    <Button
                      type="button"
                      variant="icon"
                      aria-label={t("remove", { index: index + 1 })}
                      onClick={() => update(items.filter((entry) => entry.key !== item.key))}
                    >
                      <Trash2Icon aria-hidden />
                    </Button>
                  </div>
                </div>
                <div className="grid gap-2 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
                  <div className="min-w-0">
                    <TimeField
                      form={form}
                      name={name("time")}
                      label={t("time")}
                      defaultValue={item.time}
                      showLabel
                    />
                    <p
                      {...form.errorProps(name("time"))}
                      className="mt-1 text-small text-destructive empty:hidden"
                    >
                      {form.fieldError(name("time"))}
                    </p>
                  </div>
                  <FormField form={form} name={name("title")} label={t("title")}>
                    <Input
                      {...form.controlProps(name("title"))}
                      lang={locale}
                      dir={dir}
                      defaultValue={item.title}
                      placeholder={t("titleExample")}
                      maxLength={EVENT_AUTHORING.programTitleMaxLength}
                    />
                  </FormField>
                </div>
                <FormField form={form} name={name("speaker")} label={t("speaker")}>
                  <Input
                    {...form.controlProps(name("speaker"))}
                    lang={locale}
                    dir={dir}
                    defaultValue={item.speaker}
                    placeholder={t("speakerExample")}
                    maxLength={EVENT_AUTHORING.programSpeakerMaxLength}
                  />
                </FormField>
                <FormField form={form} name={name("description")} label={t("description")}>
                  <Textarea
                    {...form.controlProps(name("description"))}
                    lang={locale}
                    dir={dir}
                    defaultValue={item.description}
                    placeholder={t("descriptionExample")}
                    maxLength={EVENT_AUTHORING.programDescriptionMaxLength}
                  />
                </FormField>
              </li>
            );
          })}
        </ol>
        {items.length < EVENT_AUTHORING.programMaxItems ? (
          <Button
            type="button"
            variant="secondary"
            className="self-start"
            onClick={() =>
              update([...items, keyed({ time: "", title: "", speaker: "", description: "" })])
            }
          >
            <PlusIcon aria-hidden />
            {t("add")}
          </Button>
        ) : null}
      </div>
    </div>
  );
}

/** Step 4: who the event is for and its programme, in the language it is written in. */
export function ProgrammeSection({
  eventId,
  action,
  locale,
  initial,
}: {
  eventId: string;
  action: SafeAction<{ eventId: string; savedAt: string }>;
  locale: Locale;
  initial: { program: ProgramValue[]; targetAudience: string };
}) {
  const t = useTranslations("eventEditor.programme");
  return (
    <StepForm
      step="programme"
      eventId={eventId}
      schema={programmeStepSchema}
      action={action}
      title={t("sectionTitle")}
      intro={t("intro")}
    >
      {(form) => (
        <ProgrammeFields
          form={form}
          locale={locale}
          prefix={`translations.${locale}.`}
          initial={initial}
        />
      )}
    </StepForm>
  );
}
