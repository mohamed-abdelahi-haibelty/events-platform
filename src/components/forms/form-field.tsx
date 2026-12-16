import type { ReactNode } from "react";

import type { useActionForm } from "./use-action-form";

type Form = Pick<
  ReturnType<typeof useActionForm<unknown>>,
  "labelProps" | "errorProps" | "fieldError"
> & {
  /** A short tag beside the label of a required field that is still empty. */
  missingLabel?: (name: string) => string | undefined;
};

/** Label above the control, optional hint, and the error linked to the control. */
export function FormField({
  form,
  name,
  label,
  hint,
  children,
  className,
}: {
  form: Form;
  name: string;
  label: string;
  hint?: string | undefined;
  children: ReactNode;
  className?: string;
}) {
  const missing = form.missingLabel?.(name);
  return (
    <div className={className ?? "min-w-0"}>
      <label {...form.labelProps(name)} className="mb-1.5 block text-small font-semibold">
        {label}
        {missing ? (
          <span className="ms-2 text-xs font-semibold text-warning">{missing}</span>
        ) : null}
      </label>
      {children}
      {hint ? <p className="mt-1 text-small text-muted-foreground">{hint}</p> : null}
      <p {...form.errorProps(name)} className="mt-1 text-small text-destructive empty:hidden">
        {form.fieldError(name)}
      </p>
    </div>
  );
}
