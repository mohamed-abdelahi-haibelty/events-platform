"use client";

import { useSyncExternalStore } from "react";

import { FormAlert } from "@/components/forms/form-alert";
import { readForm, useActionForm } from "@/components/forms/use-action-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useRouter } from "@/lib/i18n/navigation";
import { deleteTaxonomyAction, saveTaxonomyAction } from "../actions";
import type { AdminTaxonomyItem } from "../admin-queries";
import type { TaxonomyKind } from "../lib/merge";
import { saveTaxonomySchema, taxonomyItemSchema } from "../schemas";

const fields = ["nameFr", "nameAr", "nameEn", "slug", "position"] as const;
type Labels = Record<
  | (typeof fields)[number]
  | "active"
  | "save"
  | "add"
  | "pending"
  | "remove"
  | "confirmRemove"
  | "slugHint",
  string
>;

export function TaxonomyForm({
  kind,
  item,
  labels,
}: {
  kind: TaxonomyKind;
  item: AdminTaxonomyItem | undefined;
  labels: Labels;
}) {
  const router = useRouter();
  const hydrated = useSyncExternalStore(
    () => () => undefined,
    () => true,
    () => false,
  );
  const back = () => router.replace({ pathname: "/admin/taxonomy", query: { kind } });
  const form = useActionForm({
    schema: saveTaxonomySchema,
    action: saveTaxonomyAction,
    readValues: (element) => ({ ...readForm(element), kind, id: item?.id }),
    onSuccess: back,
  });
  const deletion = useActionForm({
    schema: taxonomyItemSchema,
    action: deleteTaxonomyAction,
    readValues: () => ({ kind, id: item?.id }),
    onSuccess: back,
  });
  return (
    <div className="flex flex-col gap-4">
      <form {...form.formProps} method="post" className="grid gap-3 sm:grid-cols-2">
        {fields.map((name) => (
          <div key={name} className="grid gap-1">
            <label {...form.labelProps(name)} className="text-sm font-semibold">
              {labels[name]}
            </label>
            <Input
              {...form.controlProps(name)}
              defaultValue={item?.[name] ?? (name === "position" ? 0 : "")}
              dir={name === "nameAr" ? "rtl" : "ltr"}
              type={name === "position" ? "number" : "text"}
              readOnly={name === "slug" && item?.wasUsed}
              className="min-h-11"
            />
            {name === "slug" && !item ? (
              <p className="text-xs text-muted-foreground">{labels.slugHint}</p>
            ) : null}
            <p {...form.errorProps(name)} className="text-sm text-destructive empty:hidden">
              {form.fieldError(name)}
            </p>
          </div>
        ))}
        <label className="flex min-h-11 items-center gap-2 text-sm font-semibold">
          <input
            type="checkbox"
            {...form.controlProps("isActive")}
            defaultChecked={item?.isActive ?? true}
          />
          {labels.active}
        </label>
        <div className="flex flex-col gap-2 sm:col-span-2">
          <FormAlert message={form.formError} />
          <Button
            {...form.submitProps}
            disabled={!hydrated || form.pending}
            className="min-h-11 self-start"
          >
            {form.pending ? labels.pending : item ? labels.save : labels.add}
          </Button>
        </div>
      </form>
      {item && !item.wasUsed ? (
        <details>
          <summary className="min-h-11 cursor-pointer content-center text-sm font-semibold text-destructive">
            {labels.remove}
          </summary>
          <form {...deletion.formProps} method="post" className="grid gap-2">
            <FormAlert message={deletion.formError} />
            <Button
              {...deletion.submitProps}
              disabled={!hydrated || deletion.pending}
              variant="destructive"
              className="min-h-11 justify-self-start"
            >
              {deletion.pending ? labels.pending : labels.confirmRemove}
            </Button>
          </form>
        </details>
      ) : null}
    </div>
  );
}
