"use client";

import { SlidersHorizontalIcon } from "lucide-react";
import { useId, useState, type ReactNode } from "react";

import { cn } from "@/lib/utils";

/**
 * The search, filters and order of a list: behind one button on a phone, so the list
 * starts on the first screen, and always open on a computer.
 */
export function FoldOnPhone({
  label,
  active,
  children,
}: {
  label: string;
  /** How many of them narrow the list now: the count shows, and they start open. */
  active: number;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(active > 0);
  const id = useId();
  return (
    <>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((current) => !current)}
        className="flex h-11 w-fit items-center gap-2 rounded-full bg-muted px-4 text-sm font-semibold focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none lg:hidden"
      >
        <SlidersHorizontalIcon aria-hidden className="size-4" />
        {label}
        {active > 0 ? (
          <span className="rounded-full bg-foreground px-1.75 py-px text-xs font-bold text-background tabular-nums">
            {active}
          </span>
        ) : null}
      </button>
      <div id={id} className={cn(open ? "flex flex-col gap-3" : "hidden", "lg:contents")}>
        {children}
      </div>
    </>
  );
}
