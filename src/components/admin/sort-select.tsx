"use client";

import { FormSelect } from "@/components/form-select";
import { Label } from "@/components/ui/label";
import { useRouter } from "@/lib/i18n/navigation";

type RouterHref = Parameters<ReturnType<typeof useRouter>["push"]>[0];
export type SortOption = { value: string; label: string; href: RouterHref };

/** A queue's order: a labelled select that opens the list in the chosen order. */
export function SortSelect({
  label,
  options,
  value,
}: {
  label: string;
  options: readonly SortOption[];
  value: string;
}) {
  const router = useRouter();
  return (
    <div className="flex items-center gap-2">
      <Label htmlFor="admin-sort" className="shrink-0 text-sm font-semibold">
        {label}
      </Label>
      <div className="min-w-0 flex-1 lg:w-60 lg:flex-none">
        <FormSelect
          control={{ name: "sort", id: "admin-sort" }}
          options={options.map(({ value: optionValue, label: optionLabel }) => ({
            value: optionValue,
            label: optionLabel,
          }))}
          defaultValue={value}
          onValueChange={(next) => {
            const option = options.find((entry) => entry.value === next);
            if (option && option.value !== value) router.push(option.href);
          }}
        />
      </div>
    </div>
  );
}
