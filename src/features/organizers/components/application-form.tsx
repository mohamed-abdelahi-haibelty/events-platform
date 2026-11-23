"use client";

import { ArrowLeftIcon, ArrowRightIcon, CheckIcon } from "lucide-react";
import { useLocale } from "next-intl";
import { useRef, useState } from "react";
import { flushSync } from "react-dom";

import { FormAlert } from "@/components/forms/form-alert";
import { readForm, useActionForm } from "@/components/forms/use-action-form";
import { type AttachedDocument, DocumentUploader } from "@/components/media/document-uploader";
import { ImageUploader } from "@/components/media/image-uploader";
import { Turnstile } from "@/components/turnstile";
import { Button } from "@/components/ui/button";
import { track } from "@/lib/analytics/track";
import { markOrganizerApplicationSubmitted } from "@/lib/push/prompt-milestones";
import { ORGANIZER, type Locale } from "@/lib/config";
import type { SafeAction } from "@/lib/safe-action";
import { cn } from "@/lib/utils";

import { organizerApplicationSchema } from "../schemas";
import {
  ContactFields,
  OrganisationFields,
  type ProfileFieldLabels,
  type ProfileFieldValues,
} from "./profile-fields";

/** Fields of the first step (organisation); the rest belong to the second. */
const STEP_ONE = ["name", "organizationType", "cityId", "description", "websiteUrl"] as const;

export type ApplicationFormLabels = ProfileFieldLabels & {
  stepOne: string;
  stepTwo: string;
  /** "Step 1 of 2 · …" lines shown on phones. */
  stepOneProgress: string;
  stepTwoProgress: string;
  logo: string;
  documents: string;
  documentsHint: string;
  declaration: string;
  next: string;
  back: string;
  submit: string;
  pending: string;
};
export type ApplicationInitial = ProfileFieldValues & {
  logoPublicId: string | null;
  /** Documents already attached (resubmission), with a translated display name. */
  documents: AttachedDocument[];
};

/**
 * The organizer application: two steps on phones (organisation, then contact and
 * documents), one page on desktop. Also used to edit and resubmit a rejected one.
 */
export function ApplicationForm({
  labels,
  cities,
  siteKey,
  initial,
  action,
  destination,
}: {
  labels: ApplicationFormLabels;
  cities: { id: string; label: string }[];
  siteKey: string;
  initial: ApplicationInitial | null;
  action: SafeAction<{ organizerId: string }>;
  /** Status page, opened once the application is received. */
  destination: string;
}) {
  const locale = useLocale() as Locale;
  const [step, setStep] = useState<1 | 2>(1);
  const [logo, setLogo] = useState(initial?.logoPublicId ?? null);
  const [documents, setDocuments] = useState<AttachedDocument[]>(initial?.documents ?? []);
  const [token, setToken] = useState("");
  const [challenge, setChallenge] = useState(0);
  const started = useRef(false);
  const topRef = useRef<HTMLDivElement>(null);

  const form = useActionForm({
    schema: organizerApplicationSchema,
    action: async (input, requestLocale) => {
      const result = await action(input, requestLocale);
      // Turnstile tokens are single-use: a refused submission needs a new one.
      if (!result.ok) {
        setToken("");
        setChallenge((value) => value + 1);
      }
      return result;
    },
    readValues: (element) => ({
      ...readForm(element),
      documents: new FormData(element).getAll("documents"),
    }),
    onInvalid(fields) {
      if (step === 2 && fields.some((field) => (STEP_ONE as readonly string[]).includes(field)))
        flushSync(() => setStep(1));
    },
    onSuccess: ({ organizerId }) => {
      markOrganizerApplicationSubmitted(organizerId);
      window.location.assign(destination);
    },
  });

  function goTo(next: 1 | 2) {
    if (next === 2 && !form.validateFields(STEP_ONE)) return;
    setStep(next);
    topRef.current?.scrollIntoView({ block: "start" });
  }

  return (
    <form
      {...form.formProps}
      onFocus={() => {
        if (started.current) return;
        started.current = true;
        track("organizer_application_started", {});
      }}
      className="flex flex-col gap-4"
    >
      <div ref={topRef} className="flex flex-col gap-2 lg:hidden">
        <div className="grid grid-cols-2 gap-1.5" aria-hidden>
          {[1, 2].map((index) => (
            <span
              key={index}
              className={cn("h-1.5 rounded-full", index <= step ? "bg-primary" : "bg-border")}
            />
          ))}
        </div>
        <p className="text-small font-semibold text-muted-foreground" aria-live="polite">
          {step === 1 ? labels.stepOneProgress : labels.stepTwoProgress}
        </p>
      </div>

      <fieldset
        className={cn(
          "flex min-w-0 flex-col gap-4 rounded-lg bg-card p-4 lg:p-6",
          step === 1 ? "" : "max-lg:hidden",
        )}
      >
        <legend className="sr-only">{labels.stepOne}</legend>
        <h2 className="hidden font-display text-h2 lg:block">{labels.stepOne}</h2>
        <OrganisationFields form={form} labels={labels} initial={initial} cities={cities} />
        <Button type="button" width="full" className="lg:hidden" onClick={() => goTo(2)}>
          {labels.next}
          <ArrowRightIcon aria-hidden className="rtl:-scale-x-100" />
        </Button>
      </fieldset>

      <fieldset
        className={cn(
          "flex min-w-0 flex-col gap-4 rounded-lg bg-card p-4 lg:p-6",
          step === 2 ? "" : "max-lg:hidden",
        )}
      >
        <legend className="sr-only">{labels.stepTwo}</legend>
        <h2 className="hidden font-display text-h2 lg:block">{labels.stepTwo}</h2>
        <ImageUploader
          kind="organizer_logo"
          label={labels.logo}
          value={logo}
          onChange={setLogo}
          name="logoPublicId"
        />
        <ContactFields form={form} labels={labels} initial={initial} />
        <div>
          <DocumentUploader
            label={labels.documents}
            hint={labels.documentsHint}
            value={documents}
            onChange={setDocuments}
            max={ORGANIZER.maxDocuments}
            name="documents"
            fieldProps={form.controlProps("documents")}
          />
          <p
            {...form.errorProps("documents")}
            className="mt-1 text-small text-destructive empty:hidden"
          >
            {form.fieldError("documents")}
          </p>
        </div>
        <div>
          <label className="flex min-h-11 items-start gap-3 text-small font-semibold">
            <input
              {...form.controlProps("declaration")}
              type="checkbox"
              className="mt-0.5 size-6 shrink-0 accent-success"
            />
            {labels.declaration}
          </label>
          <p
            {...form.errorProps("declaration")}
            className="mt-1 text-small text-destructive empty:hidden"
          >
            {form.fieldError("declaration")}
          </p>
        </div>
        <input type="hidden" name="turnstileToken" value={token} />
        <Turnstile
          key={challenge}
          siteKey={siteKey}
          locale={locale}
          action="organizer-application"
          onToken={setToken}
        />
        <FormAlert message={form.formError} />
        <div className="flex flex-col-reverse gap-2 lg:flex-row lg:justify-end">
          <Button type="button" variant="secondary" className="lg:hidden" onClick={() => goTo(1)}>
            <ArrowLeftIcon aria-hidden className="rtl:-scale-x-100" />
            {labels.back}
          </Button>
          <Button
            {...form.submitProps}
            disabled={form.pending || !token}
            width="full"
            className="lg:w-auto"
          >
            <CheckIcon aria-hidden />
            {form.pending ? labels.pending : labels.submit}
          </Button>
        </div>
      </fieldset>
    </form>
  );
}
