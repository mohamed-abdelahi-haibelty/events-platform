"use client";

import { useState, useSyncExternalStore } from "react";

import { FormAlert } from "@/components/forms/form-alert";
import { readForm, useActionForm } from "@/components/forms/use-action-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { useRouter } from "@/lib/i18n/navigation";
import { cn } from "@/lib/utils";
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
  | "removeConsequence"
  | "removeBlocked"
  | "activeHint"
  | "positionHint"
  | "slugLocked"
  | "slugHint",
  string
>;

export function TaxonomyForm({
  kind,
  item,
  labels,
  arabicClassName,
}: {
  kind: TaxonomyKind;
  item: AdminTaxonomyItem | undefined;
  labels: Labels;
  /** The Arabic font, which a French or English page does not load on its own. */
  arabicClassName: string;
}) {
  const router = useRouter();
  const hydrated = useSyncExternalStore(
    () => () => undefined,
    () => true,
    () => false,
  );
  // Back to the list, which confirms what was done and marks the entry.
  const back = (done: "saved" | "deleted", entry: string) =>
    router.replace({ pathname: "/admin/taxonomy", query: { kind, done, entry } });
  const [active, setActive] = useState(item?.isActive ?? true);
  const form = useActionForm({
    schema: saveTaxonomySchema,
    action: saveTaxonomyAction,
    readValues: (element) => ({ ...readForm(element), isActive: active, kind, id: item?.id }),
    onSuccess: (saved) => back("saved", saved.id),
  });
  const deletion = useActionForm({
    schema: taxonomyItemSchema,
    action: deleteTaxonomyAction,
    readValues: () => ({ kind, id: item?.id }),
    onSuccess: () => back("deleted", item?.id ?? ""),
  });
  const hint = (name: (typeof fields)[number]) =>
    name === "position"
      ? labels.positionHint
      : name === "slug"
        ? item?.wasUsed
          ? labels.slugLocked
          : item
            ? null
            : labels.slugHint
        : null;
  return (
    <div className="flex flex-col gap-4">
      <form {...form.formProps} method="post" className="grid gap-3 sm:grid-cols-2">
        {fields.map((name) => (
          <div key={name} className="grid content-start gap-1">
            <label {...form.labelProps(name)} className="text-sm font-semibold">
              {labels[name]}
            </label>
            <Input
              {...form.controlProps(name)}
              defaultValue={item?.[name] ?? (name === "position" ? 0 : "")}
              dir={name === "nameAr" ? "rtl" : "ltr"}
              type={name === "position" ? "number" : "text"}
              readOnly={name === "slug" && item?.wasUsed}
              className={cn(
                "min-h-11",
                name === "nameAr" && arabicClassName,
                name === "slug" &&
                  item?.wasUsed &&
                  "border border-dashed border-border bg-transparent text-muted-foreground",
              )}
            />
            {hint(name) ? <p className="text-xs text-muted-foreground">{hint(name)}</p> : null}
            <p {...form.errorProps(name)} className="text-sm text-destructive empty:hidden">
              {form.fieldError(name)}
            </p>
          </div>
        ))}
        <div className="flex items-start justify-between gap-3 rounded-md bg-muted p-3 sm:col-span-2">
          <label htmlFor="taxonomy-active" className="flex flex-col gap-0.5">
            <span className="text-sm font-semibold">{labels.active}</span>
            <span className="text-xs text-muted-foreground">{labels.activeHint}</span>
          </label>
          <Switch id="taxonomy-active" checked={active} onCheckedChange={setActive} />
        </div>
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
          <form
            {...deletion.formProps}
            method="post"
            className="grid gap-2 rounded-md border border-destructive p-3"
          >
            <p className="text-sm">{labels.removeConsequence}</p>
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
      ) : item ? (
        <p className="text-sm text-muted-foreground">{labels.removeBlocked}</p>
      ) : null}
    </div>
  );
}
