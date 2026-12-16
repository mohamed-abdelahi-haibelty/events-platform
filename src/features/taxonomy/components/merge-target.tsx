"use client";

import { useTransition } from "react";

import { FormSelect, type FormSelectOption } from "@/components/form-select";
import { useRouter } from "@/lib/i18n/navigation";

import type { TaxonomyKind } from "../lib/merge";

/** The entry to merge into: choosing one shows what the merge will do. */
export function MergeTarget({
  kind,
  sourceId,
  target,
  options,
  labels,
}: {
  kind: TaxonomyKind;
  sourceId: string;
  target: string | undefined;
  options: readonly FormSelectOption[];
  labels: { target: string; placeholder: string; pending: string };
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <div className="grid max-w-md gap-2">
      <label htmlFor="taxonomy-target" className="text-sm font-semibold">
        {labels.target}
      </label>
      <FormSelect
        control={{ name: "target", id: "taxonomy-target" }}
        options={options}
        {...(target ? { defaultValue: target } : {})}
        placeholder={labels.placeholder}
        onValueChange={(value) => {
          if (!value || value === target) return;
          startTransition(() =>
            router.replace(
              { pathname: "/admin/taxonomy", query: { kind, merge: sourceId, target: value } },
              { scroll: false },
            ),
          );
        }}
      />
      <p role="status" className="text-sm text-muted-foreground empty:hidden">
        {pending ? labels.pending : null}
      </p>
    </div>
  );
}
