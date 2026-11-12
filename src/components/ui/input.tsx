import { Input as InputPrimitive } from "@base-ui/react/input";
import { cn } from "@/lib/utils";
import type * as React from "react";

/** Shared look of every text control: 48px, borderless, `bg-input`, radius 14, 15/500. */
const fieldControlClasses =
  "w-full min-w-0 rounded-sm bg-input px-4 text-body font-medium text-foreground transition-shadow outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-40 aria-invalid:ring-2 aria-invalid:ring-destructive";

function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <InputPrimitive
      type={type}
      data-slot="input"
      className={cn(
        "h-12 file:me-3 file:border-0 file:bg-transparent file:text-sm file:font-semibold file:text-foreground",
        fieldControlClasses,
        className,
      )}
      {...props}
    />
  );
}

export { fieldControlClasses, Input };
