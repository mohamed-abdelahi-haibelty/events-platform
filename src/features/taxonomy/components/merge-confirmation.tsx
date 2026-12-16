"use client";

import { useSyncExternalStore } from "react";

import { FormAlert } from "@/components/forms/form-alert";
import { useActionForm } from "@/components/forms/use-action-form";
import { Button } from "@/components/ui/button";
import { useRouter } from "@/lib/i18n/navigation";
import { mergeTaxonomyAction } from "../actions";
import type { TaxonomyKind } from "../lib/merge";
import { mergeTaxonomySchema } from "../schemas";

export function MergeConfirmation({
  kind,
  sourceId,
  targetId,
  confirm,
  pending,
}: {
  kind: TaxonomyKind;
  sourceId: string;
  targetId: string;
  confirm: string;
  pending: string;
}) {
  const router = useRouter();
  const hydrated = useSyncExternalStore(
    () => () => undefined,
    () => true,
    () => false,
  );
  const form = useActionForm({
    schema: mergeTaxonomySchema,
    action: mergeTaxonomyAction,
    readValues: () => ({ kind, sourceId, targetId }),
    onSuccess: () =>
      router.replace({
        pathname: "/admin/taxonomy",
        query: { kind, done: "merged", entry: sourceId },
      }),
  });
  return (
    <form {...form.formProps} method="post" className="grid gap-2">
      <FormAlert message={form.formError} />
      <Button
        {...form.submitProps}
        disabled={!hydrated || form.pending}
        className="h-auto min-h-12 max-w-full justify-self-start py-2 text-start wrap-anywhere whitespace-normal"
        variant="destructive"
      >
        {form.pending ? pending : confirm}
      </Button>
    </form>
  );
}
