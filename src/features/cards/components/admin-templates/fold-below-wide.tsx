"use client";

import { ChevronDownIcon } from "lucide-react";
import { useId, useState, type ReactNode } from "react";

import { cn } from "@/lib/utils";

/** Behind one button below a wide screen (1280 px), so the list comes first; open beside it above. */
export function FoldBelowWide({ label, children }: { label: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((current) => !current)}
        className="flex h-11 w-fit items-center gap-2 rounded-full bg-muted px-4 text-sm font-semibold focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none xl:hidden"
      >
        <ChevronDownIcon
          aria-hidden
          className={cn("size-4 transition-transform", open && "rotate-180")}
        />
        {label}
      </button>
      <div id={id} className={cn(open ? "block" : "hidden", "xl:block")}>
        {children}
      </div>
    </>
  );
}
