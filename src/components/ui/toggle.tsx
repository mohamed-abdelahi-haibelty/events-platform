"use client";

import { Toggle as TogglePrimitive } from "@base-ui/react/toggle";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";
import { CheckIcon } from "lucide-react";

/**
 * Chip: 36px pill, sans 13/600, optional 15px leading icon. Inactive is white on the
 * canvas (`surface: canvas`) or muted inside a white tile (`surface: tile`). Pressed is
 * ink for a single choice, lime with a check for a multi-select. The 36px chip keeps a
 * 44px hit area through its pseudo-element.
 */
const toggleVariants = cva(
  "group/toggle relative inline-flex h-9 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-full px-3.5 text-small font-semibold whitespace-nowrap text-foreground transition-colors duration-180 outline-none after:absolute after:-inset-y-1 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-3.75",
  {
    variants: {
      surface: {
        canvas: "bg-card",
        tile: "bg-muted",
      },
      selection: {
        single: "data-pressed:bg-primary data-pressed:text-primary-foreground",
        multiple: "data-pressed:bg-brand-lime data-pressed:text-foreground",
      },
    },
    defaultVariants: {
      surface: "canvas",
      selection: "single",
    },
  },
);

type ToggleVariantProps = VariantProps<typeof toggleVariants>;

/** The check that marks a selected multi-select chip. */
function ChipCheck() {
  return <CheckIcon aria-hidden className="hidden size-3.75 group-data-pressed/toggle:block" />;
}

function Toggle({
  className,
  surface = "canvas",
  selection = "single",
  children,
  ...props
}: TogglePrimitive.Props & ToggleVariantProps) {
  return (
    <TogglePrimitive
      data-slot="toggle"
      className={cn(toggleVariants({ surface, selection, className }))}
      {...props}
    >
      {selection === "multiple" ? <ChipCheck /> : null}
      {children}
    </TogglePrimitive>
  );
}

export { ChipCheck, Toggle, toggleVariants };
export type { ToggleVariantProps };
