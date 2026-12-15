import { SearchIcon } from "lucide-react";

import { cn } from "@/lib/utils";

import { SEARCH_TEXT_MAX } from "../lib/search-text";

type Props = {
  id: string;
  label: string;
  placeholder: string;
  submitLabel: string;
  defaultValue?: string;
  /** Id of the form the field belongs to, when it stands outside it. */
  form?: string;
  className?: string;
};

/**
 * The search field with its button. Plain HTML: it submits its form with Enter or the
 * button, with or without JavaScript.
 */
export function SearchField({
  id,
  label,
  placeholder,
  submitLabel,
  defaultValue,
  form,
  className,
}: Props) {
  return (
    <div
      role="search"
      className={cn(
        "flex h-12 min-w-0 flex-1 items-center rounded-full bg-card ps-4.5 text-foreground has-[input:focus-visible]:ring-2 has-[input:focus-visible]:ring-ring",
        className,
      )}
    >
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <input
        id={id}
        type="search"
        name="q"
        form={form}
        defaultValue={defaultValue}
        placeholder={placeholder}
        maxLength={SEARCH_TEXT_MAX}
        enterKeyHint="search"
        autoComplete="off"
        className="h-full min-w-0 flex-1 bg-transparent text-body font-medium text-ellipsis outline-none placeholder:text-muted-foreground"
      />
      <button
        type="submit"
        form={form}
        aria-label={submitLabel}
        className="m-0.5 inline-flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full bg-primary text-primary-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
      >
        <SearchIcon aria-hidden className="size-4.5" />
      </button>
    </div>
  );
}
