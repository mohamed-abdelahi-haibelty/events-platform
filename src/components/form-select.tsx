"use client";

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export type FormSelectOption = { value: string; label: string; lang?: string };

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
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value} lang={option.lang}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
