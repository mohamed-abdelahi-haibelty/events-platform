"use client";

import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export type FormSelectOption = {
  value: string;
  label: string;
  lang?: string;
  /** Options of one group follow each other and are listed under its name. */
  group?: string;
  /** Shown but not choosable; say why in `hint`. */
  disabled?: boolean;
  /** A second, quieter line under the label (why it is disabled, what it replaces). */
  hint?: string;
};

/** Consecutive options that share a group. */
function grouped(options: readonly FormSelectOption[]) {
  const groups: { name: string | undefined; options: FormSelectOption[] }[] = [];
  for (const option of options) {
    const last = groups.at(-1);
    if (last && last.name === option.group) last.options.push(option);
    else groups.push({ name: option.group, options: [option] });
  }
  return groups;
}

type Props = {
  /** `useActionForm().controlProps(name)`: name, id and the error wiring. */
  control: {
    name: string;
    id: string;
    "data-field"?: string;
    "aria-invalid"?: boolean | undefined;
    "aria-describedby"?: string | undefined;
  };
  options: readonly FormSelectOption[];
  defaultValue?: string | null | undefined;
  /** Trigger text while nothing is chosen. */
  placeholder?: string;
  required?: boolean;
  /** Called with the chosen value (a hidden input changes without a form event). */
  onValueChange?: (value: string | null) => void;
};

/**
 * The project's select field: the shadcn select bound to a form. The chosen value is
 * submitted through the select's hidden input under `control.name` ("" when nothing is
 * chosen), so `readForm` and the action schemas see the same value a native select gave.
 */
export function FormSelect({
  control,
  options,
  defaultValue,
  placeholder,
  required,
  onValueChange,
}: Props) {
  const { name, id, ...wiring } = control;
  const initial = options.some((option) => option.value === defaultValue) ? defaultValue : null;
  return (
    <Select
      name={name}
      items={options}
      defaultValue={initial ?? null}
      required={required ?? false}
      {...(onValueChange ? { onValueChange: (value: string | null) => onValueChange(value) } : {})}
    >
      <SelectTrigger id={id} className="w-full" {...wiring}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        {grouped(options).map(({ name: group, options: items }) => {
          const list = items.map((option) => (
            <SelectItem
              key={option.value}
              value={option.value}
              lang={option.lang}
              disabled={option.disabled ?? false}
            >
              {option.hint ? (
                <span className="flex min-w-0 flex-col">
                  <span>{option.label}</span>
                  <span className="text-xs font-normal text-muted-foreground">{option.hint}</span>
                </span>
              ) : (
                option.label
              )}
            </SelectItem>
          ));
          return group ? (
            <SelectGroup key={group}>
              <SelectLabel>{group}</SelectLabel>
              {list}
            </SelectGroup>
          ) : (
            list
          );
        })}
      </SelectContent>
    </Select>
  );
}
