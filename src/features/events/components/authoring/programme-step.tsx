"use client";

import { ArrowDownIcon, ArrowUpIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { FormField } from "@/components/forms/form-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { EVENT_AUTHORING, type Locale } from "@/lib/config";
import type { SafeAction } from "@/lib/safe-action";

import { programmeStepSchema } from "../../schemas";
import { type StepFormApi, StepForm } from "./step-form";

export type ProgramValue = { time: string; title: string; speaker: string; description: string };
type Item = ProgramValue & { key: number };
let nextKey = 0;
const keyed = (item: ProgramValue): Item => ({ ...item, key: (nextKey += 1) });

/** One language's ordered programme items and target audience. */
function ProgrammeEditor({
  form,
  locale,
  initial,
}: {
  form: StepFormApi;
  locale: Locale;
  initial: { program: ProgramValue[]; targetAudience: string };
}) {
  const t = useTranslations("eventEditor.programme");
  const [items, setItems] = useState(() => initial.program.map(keyed));
  const dir = locale === "ar" ? "rtl" : "ltr";
  const base = `translations.${locale}`;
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
  return (
    <div className="flex flex-col gap-3">
      <ol className="flex flex-col gap-3">
        {items.map((item, index) => {
          const name = (field: keyof ProgramValue) => `${base}.program.${index}.${field}`;
          return (
            <li key={item.key} className="flex flex-col gap-3 rounded-md bg-muted p-3">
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
              <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,3fr)] gap-2">
                <FormField form={form} name={name("time")} label={t("time")}>
                  <Input
                    {...form.controlProps(name("time"))}
                    type="time"
                    dir="ltr"
                    defaultValue={item.time}
                  />
                </FormField>
                <FormField form={form} name={name("title")} label={t("title")}>
                  <Input
                    {...form.controlProps(name("title"))}
                    lang={locale}
                    dir={dir}
                    defaultValue={item.title}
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
                  maxLength={EVENT_AUTHORING.programSpeakerMaxLength}
                />
              </FormField>
              <FormField form={form} name={name("description")} label={t("description")}>
                <Textarea
                  {...form.controlProps(name("description"))}
                  lang={locale}
                  dir={dir}
                  defaultValue={item.description}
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
      <FormField
        form={form}
        name={`${base}.targetAudience`}
        label={t("audience")}
        hint={t("audienceHint")}
      >
        <Textarea
          {...form.controlProps(`${base}.targetAudience`)}
          lang={locale}
          dir={dir}
          defaultValue={initial.targetAudience}
          maxLength={EVENT_AUTHORING.audienceMaxLength}
        />
      </FormField>
    </div>
  );
}

/** Step 3: the programme and the audience, in each language the event is written in. */
export function ProgrammeStep({
  eventId,
  autosave,
  action,
  translations,
  languages,
}: {
  eventId: string;
  autosave: boolean;
  action: SafeAction<{ eventId: string; savedAt: string }>;
  /** Languages that exist (content language first). */
  translations: { locale: Locale; program: ProgramValue[]; targetAudience: string }[];
  languages: Record<Locale, string>;
}) {
  const t = useTranslations("eventEditor.programme");
  const first = translations[0]?.locale ?? "fr";
  return (
    <StepForm
      step="programme"
      eventId={eventId}
      autosave={autosave}
      schema={programmeStepSchema}
      action={action}
    >
      {(form) => (
        <>
          <p className="text-small text-muted-foreground">{t("intro")}</p>
          <Tabs defaultValue={first}>
            {translations.length > 1 ? (
              <TabsList aria-label={t("languages")}>
                {translations.map((entry) => (
                  <TabsTrigger key={entry.locale} value={entry.locale}>
                    <span lang={entry.locale}>{languages[entry.locale]}</span>
                  </TabsTrigger>
                ))}
              </TabsList>
            ) : null}
            {translations.map((entry) => (
              <TabsContent key={entry.locale} value={entry.locale} keepMounted className="mt-3">
                <ProgrammeEditor form={form} locale={entry.locale} initial={entry} />
              </TabsContent>
            ))}
          </Tabs>
        </>
      )}
    </StepForm>
  );
}
