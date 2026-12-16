"use client";

import { useLocale, useTranslations } from "next-intl";
import { type FormEvent, useId, useRef, useState, useTransition } from "react";
import type { z } from "zod";

import { reportError } from "@/lib/errors/report";
import { fieldMessages } from "@/lib/errors/validation";
import { holdReload } from "@/lib/pwa/reload-guard";
import type { SafeAction } from "@/lib/safe-action";

type UseActionFormOptions<Output> = {
  /** The schema the action parses with, for instant feedback before the request. */
  schema: z.ZodType;
  action: SafeAction<Output>;
  readValues?: (form: HTMLFormElement) => Record<string, unknown>;
  onSuccess?: (data: Output) => void;
  /**
   * Called with the invalid field names before focus moves to the first one, so a
   * multi-step form can show the step holding it (update the DOM synchronously).
   */
  onInvalid?: (fields: string[]) => void;
};

/** Reads the named controls of a form: text as strings, checkboxes as booleans. */
export function readForm(form: HTMLFormElement): Record<string, unknown> {
  const values: Record<string, unknown> = {};
  for (const element of Array.from(form.elements)) {
    if (
      !(
        element instanceof HTMLInputElement ||
        element instanceof HTMLTextAreaElement ||
        element instanceof HTMLSelectElement
      ) ||
      element.name === "" ||
      element.disabled
    ) {
      continue;
    }
    if (element instanceof HTMLInputElement && element.type === "checkbox") {
      values[element.name] = element.checked;
    } else if (element instanceof HTMLInputElement && element.type === "radio") {
      if (element.checked) values[element.name] = element.value;
    } else if (!(element instanceof HTMLInputElement && element.type === "file")) {
      values[element.name] = element.value;
    }
  }
  return values;
}

/**
 * Binds a form to a safe action: validates with the action's schema first, then calls
 * the action with the page's locale. Field errors appear under their fields (linked
 * with `aria-describedby`) and focus moves to the first invalid one; form-level errors
 * go to an alert region above the submit button; the submit button is disabled while
 * pending. Inputs stay uncontrolled, so entered data is never lost on error.
 *
 * The form must be inside `FormMessagesProvider` (validation and network messages).
 */
export function useActionForm<Output>({
  schema,
  action,
  onSuccess,
  onInvalid,
  readValues,
}: UseActionFormOptions<Output>) {
  const locale = useLocale();
  const tValidation = useTranslations("validation");
  const tForms = useTranslations("forms");
  const formRef = useRef<HTMLFormElement>(null);
  const idPrefix = useId();
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string>();
  const [errorCode, setErrorCode] = useState<string>();
  const [pending, startTransition] = useTransition();

  const fieldId = (name: string) => `${idPrefix}-${name}`;
  const errorId = (name: string) => `${idPrefix}-${name}-error`;

  /** Focuses the first control, in page order, that has an error. */
  function focusFirstInvalid(errors: Record<string, string>) {
    const controls = formRef.current?.querySelectorAll<HTMLElement>("[data-field]") ?? [];
    const first = Array.from(controls).find((control) => {
      const field = control.dataset.field;
      return field !== undefined && field in errors;
    });
    first?.focus();
  }

  function showErrors(fields: Record<string, string>, message?: string, focus = true) {
    setFieldErrors(fields);
    setFormError(message);
    const invalid = Object.keys(fields);
    if (invalid.length && focus) onInvalid?.(invalid);
    if (focus) focusFirstInvalid(fields);
  }

  function translateErrors(error: z.ZodError): Record<string, string> {
    // Each message takes only its own argument (`min` or `max`).
    const translate = tValidation as unknown as (
      key: string,
      values?: Record<string, number>,
    ) => string;
    return Object.fromEntries(
      Object.entries(fieldMessages(error)).map(([field, { key, values: args }]) => [
        field,
        translate(key, args),
      ]),
    );
  }

  /** Checks only `names` (one step of a multi-step form); true when they are valid. */
  function validateFields(names: readonly string[]): boolean {
    const form = formRef.current;
    if (!form) return false;
    const parsed = schema.safeParse((readValues ?? readForm)(form));
    const errors = parsed.success ? {} : translateErrors(parsed.error);
    const relevant = Object.fromEntries(
      Object.entries(errors).filter(([field]) => names.includes(field)),
    );
    showErrors(relevant);
    return Object.keys(relevant).length === 0;
  }

  /**
   * After a change: drops the errors of fields that are now valid, never adds one (new
   * errors wait for the next submit, so typing is not interrupted).
   */
  function clearFixedErrors() {
    const form = formRef.current;
    if (!form) return;
    setFieldErrors((current) => {
      const shown = Object.keys(current);
      if (!shown.length) return current;
      const parsed = schema.safeParse((readValues ?? readForm)(form));
      const now = parsed.success ? {} : translateErrors(parsed.error);
      const kept = shown.filter((field) => field in now);
      if (kept.length === shown.length && kept.every((field) => now[field] === current[field]))
        return current;
      return Object.fromEntries(kept.map((field) => [field, now[field] ?? ""]));
    });
  }

  /**
   * Validates and sends the form; resolves with whether the action succeeded. `quiet`
   * (autosave) shows errors without moving focus, so typing is never interrupted.
   */
  function submit({ quiet = false }: { quiet?: boolean } = {}): Promise<boolean> {
    const form = formRef.current;
    if (!form) return Promise.resolve(false);
    const values = (readValues ?? readForm)(form);
    const focus = !quiet;

    const parsed = schema.safeParse(values);
    if (!parsed.success) {
      showErrors(translateErrors(parsed.error), undefined, focus);
      return Promise.resolve(false);
    }

    return new Promise((resolve) => {
      startTransition(async () => {
        // A "new version" refresh waits until the submission has an answer.
        const releaseReload = holdReload();
        try {
          const result = await action(values, locale);
          setErrorCode(result.ok ? undefined : result.error.code);
          if (result.ok) {
            showErrors({}, undefined, focus);
            onSuccess?.(result.data);
          } else {
            showErrors(result.error.fields ?? {}, result.error.message, focus);
          }
          resolve(result.ok);
        } catch (error) {
          // The request itself failed: say so plainly, and report it only when the
          // network is up (an offline request is not a bug).
          if (!navigator.onLine) {
            showErrors({}, tForms("offline"), focus);
          } else {
            reportError(error);
            showErrors({}, tForms("unreachable"), focus);
          }
          resolve(false);
        } finally {
          releaseReload();
        }
      });
    });
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void submit();
  }

  return {
    pending,
    /** Shown in the alert region above the submit button. */
    formError,
    /** The code behind `formError`, for a form that offers a way past one refusal. */
    errorCode,
    fieldError: (name: string): string | undefined => fieldErrors[name],
    validateFields,
    clearFixedErrors,
    submit,
    formProps: { ref: formRef, onSubmit, noValidate: true },
    /** Spread on the control of field `name`. */
    controlProps: (name: string) => ({
      name,
      id: fieldId(name),
      "data-field": name,
      "aria-invalid": name in fieldErrors ? true : undefined,
      "aria-describedby": name in fieldErrors ? errorId(name) : undefined,
    }),
    /** Spread on the field's label. */
    labelProps: (name: string) => ({ htmlFor: fieldId(name) }),
    /** Spread on the field's error text. */
    errorProps: (name: string) => ({ id: errorId(name) }),
    submitProps: { type: "submit" as const, disabled: pending },
  };
}
