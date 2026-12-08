"use client";

import {
  ArchiveIcon,
  ArchiveRestoreIcon,
  ArrowDownIcon,
  ArrowUpIcon,
  CheckIcon,
  CopyIcon,
  GripVerticalIcon,
  LayoutTemplateIcon,
  MoreHorizontalIcon,
  PlusIcon,
  Trash2Icon,
  UsersIcon,
  XIcon,
} from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useRef, useState } from "react";

import { FormField } from "@/components/forms/form-field";
import { FormSelect } from "@/components/form-select";
import { QuestionFields, type ShownQuestion } from "@/components/question-fields";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { buildConsentFieldList } from "@/features/registrations/lib/consent-fields";
import {
  presetOrder,
  presetQuestions,
  QUESTION_PRESETS,
  type QuestionPresetName,
} from "@/features/registrations/lib/presets";
import {
  hasOptions,
  PROFILE_FIELDS,
  QUESTION_KINDS,
  toShownQuestions,
  type ConsentField,
  type CustomQuestion,
  type ProfileField,
  type QuestionKind,
} from "@/features/registrations/lib/questions";
import { REGISTRATION_QUESTIONS as Q, type Locale } from "@/lib/config";
import type { SafeAction } from "@/lib/safe-action";
import { cn } from "@/lib/utils";

import { questionsStepSchema } from "../../schemas";
import { SwitchField } from "./editor-fields";
import { StepForm, type StepFormApi } from "./step-form";

/** What answers may already rely on, for a question saved before this visit. */
type SavedShape = { kind: QuestionKind; optionIds: Set<string>; asksRequired: boolean };

const newId = () => crypto.randomUUID();
const dirOf = (locale: Locale) => (locale === "ar" ? "rtl" : "ltr");

function blankQuestion(kind: QuestionKind): CustomQuestion {
  return {
    id: newId(),
    kind,
    label: {},
    helpText: {},
    options: hasOptions(kind)
      ? [
          { id: newId(), label: {} },
          { id: newId(), label: {} },
        ]
      : [],
    isRequired: false,
    archived: false,
  };
}

/** The editor's list in the order and shape the participant sees it, in `locale`. */
function shown(
  questions: CustomQuestion[],
  locale: Locale,
  contentLocale: Locale,
): ShownQuestion[] {
  // A question being written may have no label yet.
  return toShownQuestions(questions, locale, contentLocale).map((question) => ({
    ...question,
    label: question.label || "…",
  }));
}

function QuestionCard({
  form,
  question,
  index,
  count,
  contentLocale,
  otherLocales,
  languages,
  saved,
  locked,
  onChange,
  onMove,
  onDuplicate,
  onRemove,
  onDragStart,
  onDrop,
  hidden,
}: {
  hidden: boolean;
  form: StepFormApi;
  question: CustomQuestion;
  index: number;
  count: number;
  contentLocale: Locale;
  otherLocales: Locale[];
  languages: Record<Locale, string>;
  saved: SavedShape | undefined;
  locked: boolean;
  onChange: (question: CustomQuestion) => void;
  onMove: (to: number) => void;
  onDuplicate: () => void;
  onRemove: () => void;
  onDragStart: () => void;
  onDrop: () => void;
}) {
  const t = useTranslations("eventEditor.questions");
  const base = `questions.${index}`;
  const number = index + 1;
  const kindFixed = locked && saved !== undefined;
  // Once people registered, a question becomes required only if it already was.
  const canRequire = !locked || saved?.asksRequired === true;
  const kinds: Record<QuestionKind, string> = {
    short_text: t("kinds.short_text"),
    long_text: t("kinds.long_text"),
    single_choice: t("kinds.single_choice"),
    multiple_choice: t("kinds.multiple_choice"),
  };
  const setText = (field: "label" | "helpText", locale: Locale, value: string) =>
    onChange({ ...question, [field]: { ...question[field], [locale]: value } });
  const setOption = (position: number, locale: Locale, value: string) =>
    onChange({
      ...question,
      options: question.options.map((option, at) =>
        at === position ? { ...option, label: { ...option.label, [locale]: value } } : option,
      ),
    });
  const textField = (field: "label" | "helpText", locale: Locale, label: string) => {
    const name = `${base}.${field}.${locale}`;
    return (
      <FormField form={form} name={name} label={label}>
        <Input
          {...form.controlProps(name)}
          dir={dirOf(locale)}
          lang={locale}
          value={question[field][locale] ?? ""}
          maxLength={field === "label" ? Q.labelMaxLength : Q.helpTextMaxLength}
          onChange={(event) => setText(field, locale, event.target.value)}
        />
      </FormField>
    );
  };

  return (
    <li
      hidden={hidden}
      className={cn(
        "flex flex-col gap-3 rounded-lg bg-card p-4 shadow-[inset_0_0_0_1px_var(--border)]",
        question.archived && "bg-muted",
      )}
      onDragOver={(event) => event.preventDefault()}
      onDrop={(event) => {
        event.preventDefault();
        onDrop();
      }}
    >
      <input type="hidden" name={`${base}.id`} value={question.id} />
      <input type="hidden" name={`${base}.archived`} value={String(question.archived)} />
      <div className="flex items-center gap-2">
        <span
          draggable
          onDragStart={(event) => {
            event.dataTransfer.effectAllowed = "move";
            onDragStart();
          }}
          aria-hidden
          className="hidden cursor-grab text-muted-foreground lg:block"
        >
          <GripVerticalIcon className="size-5" />
        </span>
        <span className="me-auto rounded-full bg-brand-sky px-2.5 py-0.5 text-xs font-bold lg:me-0">
          {kinds[question.kind]}
        </span>
        <p className="min-w-0 flex-1 truncate text-small font-semibold text-muted-foreground max-lg:sr-only">
          {t("question", { index: number })}
        </p>
        <Button
          type="button"
          variant="icon"
          aria-label={t("moveUp", { index: number })}
          disabled={index === 0}
          onClick={() => onMove(index - 1)}
        >
          <ArrowUpIcon aria-hidden />
        </Button>
        <Button
          type="button"
          variant="icon"
          aria-label={t("moveDown", { index: number })}
          disabled={index === count - 1}
          onClick={() => onMove(index + 1)}
        >
          <ArrowDownIcon aria-hidden />
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button type="button" variant="icon" aria-label={t("more", { index: number })}>
                <MoreHorizontalIcon aria-hidden />
              </Button>
            }
          />
          <DropdownMenuContent align="end">
            <DropdownMenuItem onClick={onDuplicate}>
              <CopyIcon aria-hidden />
              {t("duplicate")}
            </DropdownMenuItem>
            {locked && saved ? (
              <DropdownMenuItem
                onClick={() =>
                  onChange({
                    ...question,
                    archived: !question.archived,
                    isRequired: question.isRequired && canRequire,
                  })
                }
              >
                {question.archived ? (
                  <ArchiveRestoreIcon aria-hidden />
                ) : (
                  <ArchiveIcon aria-hidden />
                )}
                {question.archived ? t("restore") : t("archive")}
              </DropdownMenuItem>
            ) : (
              <DropdownMenuItem variant="destructive" onClick={onRemove}>
                <Trash2Icon aria-hidden />
                {t("remove")}
              </DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      {question.archived ? (
        <p className="flex gap-2 text-small font-medium text-muted-foreground">
          <ArchiveIcon aria-hidden className="size-4.5 shrink-0" />
          {t("archived")}
        </p>
      ) : null}

      {textField("label", contentLocale, t("label"))}
      {kindFixed ? (
        <input type="hidden" name={`${base}.kind`} value={question.kind} />
      ) : (
        <FormField form={form} name={`${base}.kind`} label={t("kind")}>
          <FormSelect
            control={form.controlProps(`${base}.kind`)}
            options={QUESTION_KINDS.map((kind) => ({ value: kind, label: kinds[kind] }))}
            defaultValue={question.kind}
            onValueChange={(value) => {
              const kind = QUESTION_KINDS.find((entry) => entry === value);
              if (!kind || kind === question.kind) return;
              const next = blankQuestion(kind);
              onChange({
                ...question,
                kind,
                options: question.options.length ? question.options : next.options,
              });
            }}
          />
        </FormField>
      )}

      {hasOptions(question.kind) ? (
        <fieldset className="flex min-w-0 flex-col gap-2">
          <legend className="mb-1.5 text-small font-semibold">{t("options")}</legend>
          <ol className="flex flex-col gap-2">
            {question.options.map((option, position) => {
              const name = `${base}.options.${position}.label.${contentLocale}`;
              const optionLocked = locked && saved?.optionIds.has(option.id) === true;
              return (
                <li key={option.id} className="flex flex-col">
                  <input type="hidden" name={`${base}.options.${position}.id`} value={option.id} />
                  <div className="flex items-center gap-2">
                    <label htmlFor={form.controlProps(name).id} className="sr-only">
                      {t("option", { index: position + 1 })}
                    </label>
                    <Input
                      {...form.controlProps(name)}
                      dir={dirOf(contentLocale)}
                      lang={contentLocale}
                      placeholder={t("option", { index: position + 1 })}
                      value={option.label[contentLocale] ?? ""}
                      maxLength={Q.optionMaxLength}
                      onChange={(event) => setOption(position, contentLocale, event.target.value)}
                    />
                    <Button
                      type="button"
                      variant="icon"
                      aria-label={t("removeOption", { index: position + 1 })}
                      disabled={optionLocked || question.options.length <= Q.minOptions}
                      onClick={() =>
                        onChange({
                          ...question,
                          options: question.options.filter((entry) => entry.id !== option.id),
                        })
                      }
                    >
                      <XIcon aria-hidden />
                    </Button>
                  </div>
                  <p
                    {...form.errorProps(name)}
                    className="mt-1 text-small text-destructive empty:hidden"
                  >
                    {form.fieldError(name)}
                  </p>
                </li>
              );
            })}
          </ol>
          <p
            {...form.errorProps(`${base}.options`)}
            className="text-small text-destructive empty:hidden"
          >
            {form.fieldError(`${base}.options`)}
          </p>
          <Button
            type="button"
            variant="secondary"
            className="self-start"
            disabled={question.options.length >= Q.maxOptions}
            onClick={() =>
              onChange({ ...question, options: [...question.options, { id: newId(), label: {} }] })
            }
          >
            <PlusIcon aria-hidden />
            {t("addOption")}
          </Button>
        </fieldset>
      ) : null}

      {textField("helpText", contentLocale, t("helpText"))}
      <SwitchField
        name={`${base}.isRequired`}
        label={t("required")}
        hint={canRequire ? undefined : t("requiredLocked")}
        checked={question.isRequired}
        disabled={!canRequire && !question.isRequired}
        onCheckedChange={(isRequired) => onChange({ ...question, isRequired })}
      />

      {otherLocales.length ? (
        <details className="rounded-md bg-muted p-3">
          <summary className="min-h-11 cursor-pointer content-center text-small font-semibold">
            {t("translations")}
          </summary>
          <div className="flex flex-col gap-4 pt-2">
            {otherLocales.map((locale) => (
              <fieldset key={locale} className="flex min-w-0 flex-col gap-3" lang={locale}>
                <legend className="mb-1.5 text-small font-bold">{languages[locale]}</legend>
                {textField("label", locale, t("label"))}
                {question.options.map((option, position) => {
                  const name = `${base}.options.${position}.label.${locale}`;
                  return (
                    <FormField
                      key={option.id}
                      form={form}
                      name={name}
                      label={t("optionTranslation", {
                        index: position + 1,
                        option: option.label[contentLocale] ?? "",
                      })}
                    >
                      <Input
                        {...form.controlProps(name)}
                        dir={dirOf(locale)}
                        value={option.label[locale] ?? ""}
                        maxLength={Q.optionMaxLength}
                        onChange={(event) => setOption(position, locale, event.target.value)}
                      />
                    </FormField>
                  );
                })}
                {textField("helpText", locale, t("helpText"))}
              </fieldset>
            ))}
          </div>
        </details>
      ) : null}
    </li>
  );
}

/**
 * The questions step: which profile fields the organizer receives (with the
 * participant's consent, never typed again) and the event's own questions, with a live
 * preview of the participant's form. Once people registered, only changes that keep
 * their answers valid are offered (the server enforces the same rules).
 */
export function QuestionsSection({
  eventId,
  action,
  eventTypeSlug,
  contentLocale,
  otherLocales,
  languages,
  hasRegistrations,
  initial,
}: {
  eventId: string;
  action: SafeAction<{ eventId: string; savedAt: string }>;
  /** The event's type (taxonomy slug), to suggest the template that fits it. */
  eventTypeSlug: string | null;
  contentLocale: Locale;
  otherLocales: Locale[];
  languages: Record<Locale, string>;
  hasRegistrations: boolean;
  initial: { profileFields: ProfileField[]; questions: CustomQuestion[] };
}) {
  const t = useTranslations("eventEditor.questions");
  const locale = useLocale() as Locale;
  const [profile, setProfile] = useState(() => new Set(initial.profileFields));
  const [questions, setQuestions] = useState(initial.questions);
  const dragged = useRef<number | null>(null);
  const [saved] = useState(
    () =>
      new Map(
        initial.questions.map((question): [string, SavedShape] => [
          question.id,
          {
            kind: question.kind,
            optionIds: new Set(question.options.map((option) => option.id)),
            asksRequired: question.isRequired && !question.archived,
          },
        ]),
      ),
  );
  const [showArchived, setShowArchived] = useState(false);
  const inUse = questions.filter((question) => !question.archived).length;
  const archivedCount = questions.length - inUse;
  const templates = presetOrder(eventTypeSlug);
  const templateLabels: Record<QuestionPresetName, { name: string; hint: string }> = {
    studentForum: { name: t("presets.studentForum"), hint: t("presets.studentForumHint") },
    conference: { name: t("presets.conference"), hint: t("presets.conferenceHint") },
    workshop: { name: t("presets.workshop"), hint: t("presets.workshopHint") },
    hackathon: { name: t("presets.hackathon"), hint: t("presets.hackathonHint") },
    general: { name: t("presets.general"), hint: t("presets.generalHint") },
  };
  const full = inUse >= Q.maxQuestions;
  const fieldLabels: Record<ConsentField, string> = {
    first_name: t("fields.first_name"),
    last_name: t("fields.last_name"),
    email: t("fields.email"),
    phone: t("fields.phone"),
    city: t("fields.city"),
    birth_date: t("fields.birth_date"),
  };
  const kinds: Record<QuestionKind, string> = {
    short_text: t("kinds.short_text"),
    long_text: t("kinds.long_text"),
    single_choice: t("kinds.single_choice"),
    multiple_choice: t("kinds.multiple_choice"),
  };
  const consent = buildConsentFieldList(
    [...profile].map((profileField) => ({ id: profileField, kind: "profile", profileField })),
  );

  return (
    <StepForm
      step="questions"
      eventId={eventId}
      schema={questionsStepSchema}
      action={action}
      title={t("sectionTitle")}
      intro={t("sectionIntro")}
    >
      {(form) => {
        function update(next: CustomQuestion[]) {
          setQuestions(next);
          form.changed();
        }
        function move(from: number, to: number) {
          if (from === to || to < 0 || to >= questions.length) return;
          const next = [...questions];
          const [item] = next.splice(from, 1);
          if (!item) return;
          next.splice(to, 0, item);
          update(next);
        }
        return (
          <>
            <input type="hidden" name="contentLocale" value={contentLocale} />
            {hasRegistrations ? (
              <p role="note" className="rounded-md bg-brand-peach p-4 text-small font-medium">
                {t("lockedNote")}
              </p>
            ) : null}

            <fieldset className="flex min-w-0 flex-col gap-2 rounded-lg bg-brand-sky p-4">
              <legend className="float-start mb-1 font-display text-h3">{t("profileTitle")}</legend>
              <p className="clear-both text-small">{t("profileHint")}</p>
              <ul className="flex flex-wrap gap-2">
                {(["first_name", "last_name"] as const).map((field) => (
                  <li
                    key={field}
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-brand-lime px-4 text-small font-semibold"
                  >
                    <CheckIcon aria-hidden className="size-4" />
                    {fieldLabels[field]}
                    <span className="sr-only">{t("alwaysShared")}</span>
                  </li>
                ))}
                {PROFILE_FIELDS.map((field) => (
                  <li key={field}>
                    <label className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-full bg-card px-4 text-small font-semibold has-checked:bg-brand-lime has-focus-visible:ring-2 has-focus-visible:ring-ring">
                      <input
                        type="checkbox"
                        name={`profileFields.${field}`}
                        className="peer sr-only"
                        checked={profile.has(field)}
                        onChange={(event) => {
                          const next = new Set(profile);
                          if (event.target.checked) next.add(field);
                          else next.delete(field);
                          setProfile(next);
                        }}
                      />
                      <CheckIcon aria-hidden className="hidden size-4 peer-checked:block" />
                      <PlusIcon aria-hidden className="size-4 peer-checked:hidden" />
                      {fieldLabels[field]}
                    </label>
                  </li>
                ))}
              </ul>
            </fieldset>

            {questions.length ? (
              <ol className="flex flex-col gap-3" aria-label={t("listLabel")}>
                {questions.map((question, index) => (
                  <QuestionCard
                    key={question.id}
                    hidden={question.archived && !showArchived}
                    form={form}
                    question={question}
                    index={index}
                    count={questions.length}
                    contentLocale={contentLocale}
                    otherLocales={otherLocales}
                    languages={languages}
                    saved={saved.get(question.id)}
                    locked={hasRegistrations}
                    onChange={(next) =>
                      update(questions.map((entry) => (entry.id === question.id ? next : entry)))
                    }
                    onMove={(to) => move(index, to)}
                    onDuplicate={() => {
                      const copy: CustomQuestion = {
                        ...question,
                        id: newId(),
                        archived: false,
                        isRequired: question.isRequired && !hasRegistrations,
                        options: question.options.map((option) => ({ ...option, id: newId() })),
                      };
                      const next = [...questions];
                      next.splice(index + 1, 0, copy);
                      update(next);
                    }}
                    onRemove={() => update(questions.filter((entry) => entry.id !== question.id))}
                    onDragStart={() => {
                      dragged.current = index;
                    }}
                    onDrop={() => {
                      if (dragged.current !== null) move(dragged.current, index);
                      dragged.current = null;
                    }}
                  />
                ))}
              </ol>
            ) : (
              <p className="text-small text-muted-foreground">{t("empty")}</p>
            )}

            {archivedCount ? (
              <Button
                type="button"
                variant="ghost"
                className="self-start"
                aria-expanded={showArchived}
                onClick={() => setShowArchived(!showArchived)}
              >
                <ArchiveIcon aria-hidden />
                {showArchived ? t("hideArchived") : t("showArchived", { count: archivedCount })}
              </Button>
            ) : null}

            <div className="flex flex-col gap-3 rounded-lg p-4 outline-2 -outline-offset-2 outline-border outline-dashed">
              <div className="flex flex-wrap items-center gap-2">
                <DropdownMenu>
                  <DropdownMenuTrigger
                    disabled={full}
                    render={
                      <Button type="button" variant="secondary">
                        <PlusIcon aria-hidden />
                        {t("add")}
                      </Button>
                    }
                  />
                  <DropdownMenuContent align="start">
                    {QUESTION_KINDS.map((kind) => (
                      <DropdownMenuItem
                        key={kind}
                        onClick={() => update([...questions, blankQuestion(kind)])}
                      >
                        {kinds[kind]}
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
                <span className="ms-auto text-small text-muted-foreground">
                  {t("count", { count: inUse, max: Q.maxQuestions })}
                </span>
              </div>
              <p
                {...form.errorProps("questions")}
                className="text-small text-destructive empty:hidden"
              >
                {form.fieldError("questions")}
              </p>
              <div className="flex flex-col gap-2 border-t border-border pt-3">
                <p className="flex items-center gap-2 text-small font-semibold">
                  <LayoutTemplateIcon aria-hidden className="size-4.5" />
                  {t("presets.title")}
                </p>
                <ul className="grid gap-2 lg:grid-cols-2">
                  {templates.map((name, position) => {
                    const preset = QUESTION_PRESETS[name];
                    return (
                      <li key={name}>
                        <button
                          type="button"
                          disabled={inUse + preset.questions.length > Q.maxQuestions}
                          onClick={() => {
                            setProfile(new Set([...profile, ...preset.profileFields]));
                            update([
                              ...questions,
                              ...presetQuestions(preset, newId, hasRegistrations),
                            ]);
                          }}
                          className="flex min-h-11 w-full flex-col items-start gap-0.5 rounded-md bg-muted p-3 text-start focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-50"
                        >
                          <span className="flex flex-wrap items-center gap-2 text-small font-semibold">
                            {templateLabels[name].name}
                            {position === 0 ? (
                              <span className="rounded-full bg-brand-lime px-2 py-0.5 text-xs font-bold">
                                {t("presets.suggested")}
                              </span>
                            ) : null}
                          </span>
                          <span className="text-xs text-muted-foreground">
                            {templateLabels[name].hint}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            </div>

            <section
              aria-labelledby={`${eventId}-preview`}
              className="flex flex-col gap-3 rounded-lg bg-muted p-4"
            >
              <h2 id={`${eventId}-preview`} className="font-display text-h3">
                {t("preview")}
              </h2>
              <div className="flex flex-col gap-1.5">
                <p className="text-small font-semibold">{t("previewShared")}</p>
                <ul className="flex flex-wrap gap-1.5">
                  {consent.map((field) => (
                    <li
                      key={field}
                      className="rounded-full bg-card px-3 py-1 text-xs font-semibold"
                    >
                      {fieldLabels[field]}
                    </li>
                  ))}
                </ul>
              </div>
              <div inert className="flex flex-col gap-3 rounded-md bg-card p-4">
                <QuestionFields questions={shown(questions, locale, contentLocale)} />
                <span className="flex min-h-11 items-center justify-center gap-2 rounded-full bg-primary text-small font-semibold text-primary-foreground">
                  <CheckIcon aria-hidden className="size-4" />
                  {t("register")}
                </span>
              </div>
              <p className="flex gap-2 text-small text-muted-foreground">
                <UsersIcon aria-hidden className="size-4.5 shrink-0" />
                {t("summary", { questions: inUse, fields: consent.length })}
              </p>
            </section>
          </>
        );
      }}
    </StepForm>
  );
}
