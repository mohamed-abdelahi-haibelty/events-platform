"use client";
import { useState } from "react";
import { CheckIcon } from "lucide-react";
import { FormAlert } from "@/components/forms/form-alert";
import { useActionForm } from "@/components/forms/use-action-form";
import { Button } from "@/components/ui/button";
import type { SafeAction } from "@/lib/safe-action";
import { interestsSchema } from "../schemas";
import type { Choice } from "./profile-form";

export function InterestsForm({
  domains,
  selected,
  action,
  destination,
  labels,
}: {
  domains: Choice[];
  selected: string[];
  action: SafeAction<{ count: number }>;
  destination?: string;
  labels: {
    title: string;
    hint: string;
    submit: string;
    pending: string;
    skip: string;
    saved: string;
  };
}) {
  const [saved, setSaved] = useState(false);
  const form = useActionForm({
    schema: interestsSchema,
    action,
    readValues: (form) => ({ domainIds: new FormData(form).getAll("domainIds") }),
    onSuccess: () => {
      if (destination) window.location.assign(destination);
      else setSaved(true);
    },
  });
  return (
    <form {...form.formProps} className="flex flex-col gap-4 rounded-md bg-card p-4 lg:p-6">
      <fieldset>
        <legend className="mb-2 font-display text-h2 font-extrabold">{labels.title}</legend>
        <p className="mb-4 text-small text-muted-foreground">{labels.hint}</p>
        <div className="flex flex-wrap gap-2">
          {domains.map((domain) => (
            <label key={domain.id} className="relative cursor-pointer">
              <input
                type="checkbox"
                name="domainIds"
                value={domain.id}
                defaultChecked={selected.includes(domain.id)}
                className="peer sr-only"
              />
              <span className="inline-flex min-h-11 items-center gap-2 rounded-full bg-muted px-4 py-2 text-small font-semibold peer-checked:bg-accent peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-focus-visible:ring-offset-2 peer-checked:[&_svg]:opacity-100">
                <CheckIcon aria-hidden className="size-4 opacity-0" />
                {domain.label}
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <FormAlert message={form.formError} />
      <p role="status" className="text-small text-success empty:hidden">
        {saved ? labels.saved : null}
      </p>
      <Button {...form.submitProps} width="full">
        {form.pending ? labels.pending : labels.submit}
      </Button>
      {destination ? (
        <a
          href={destination}
          className="inline-flex min-h-11 items-center justify-center rounded-full text-small font-semibold underline focus-visible:ring-2"
        >
          {labels.skip}
        </a>
      ) : null}
    </form>
  );
}
