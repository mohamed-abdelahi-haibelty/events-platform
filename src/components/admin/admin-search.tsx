import { SearchIcon } from "lucide-react";

import { SearchShortcut } from "@/components/admin/search-shortcut";
import { buttonVariants } from "@/components/ui/button-variants";
import { Input } from "@/components/ui/input";

export type AdminSearchProps = {
  action: string;
  /** What can be searched, always visible above the field. */
  label: string;
  /** An example value, not the instructions: it disappears while typing. */
  placeholder?: string;
  submitLabel: string;
  defaultValue: string;
  /** Other query parameters to keep (the status filter, the sort order). */
  keep: Readonly<Record<string, string>>;
};

/**
 * The search of an admin list: a plain GET form, so it works before (and without)
 * JavaScript. On a computer "/" moves to it.
 */
export function AdminSearch({
  action,
  label,
  placeholder,
  submitLabel,
  defaultValue,
  keep,
}: AdminSearchProps) {
  return (
    <form action={action} method="get" role="search" className="flex flex-col gap-1.5">
      {Object.entries(keep).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <label htmlFor="admin-search" className="text-xs font-semibold text-muted-foreground">
        {label}
      </label>
      <div className="flex gap-2">
        <div className="relative min-w-0 flex-1 lg:w-80 lg:flex-none">
          <Input
            id="admin-search"
            type="search"
            name="q"
            dir="auto"
            defaultValue={defaultValue}
            placeholder={placeholder}
            aria-keyshortcuts="/"
            // An empty field reads left to right even on an Arabic page: both sides clear "/".
            className="peer h-11 lg:bg-card lg:pe-11 rtl:lg:px-11"
          />
          <kbd
            aria-hidden
            className="pointer-events-none absolute end-3 top-1/2 hidden -translate-y-1/2 rounded-sm border border-border px-1.5 text-xs text-muted-foreground peer-focus:hidden lg:block"
          >
            /
          </kbd>
        </div>
        <button
          type="submit"
          className={buttonVariants({ variant: "icon", className: "bg-muted lg:bg-card" })}
          aria-label={submitLabel}
        >
          <SearchIcon aria-hidden />
        </button>
      </div>
      <SearchShortcut target="admin-search" />
    </form>
  );
}
