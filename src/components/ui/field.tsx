import { cn } from "@/lib/utils";
import type * as React from "react";

import { Label } from "@/components/ui/label";

/**
 * Form fields: label above the control (6px gap), hint in muted 12, error in destructive
 * 12 announced politely. Two short fields can share a row with `FieldRow`.
 */

function FieldSet({ className, ...props }: React.ComponentProps<"fieldset">) {
  return (
    <fieldset
      data-slot="field-set"
      className={cn("flex min-w-0 flex-col gap-3", className)}
      {...props}
    />
  );
}

function FieldLegend({ className, ...props }: React.ComponentProps<"legend">) {
  return (
    <legend
      data-slot="field-legend"
      className={cn("mb-1.5 text-small font-semibold text-foreground", className)}
      {...props}
    />
  );
}

/** Groups fields inside one tile, 16px apart. */
function FieldGroup({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="field-group"
      className={cn("flex w-full flex-col gap-4", className)}
      {...props}
    />
  );
}

/** Two short fields on one row (date start / end, domain / city). */
function FieldRow({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div data-slot="field-row" className={cn("grid grid-cols-2 gap-2.5", className)} {...props} />
  );
}

function Field({
  className,
  orientation = "vertical",
  ...props
}: React.ComponentProps<"div"> & { orientation?: "vertical" | "horizontal" }) {
  return (
    <div
      role="group"
      data-slot="field"
      data-orientation={orientation}
      className={cn(
        "group/field flex w-full",
        orientation === "vertical" ? "flex-col gap-1.5" : "flex-row items-start gap-3",
        className,
      )}
      {...props}
    />
  );
}

/** Text column of a horizontal field (title and hint beside a switch or checkbox). */
function FieldContent({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="field-content"
      className={cn("flex flex-1 flex-col gap-0.5", className)}
      {...props}
    />
  );
}

function FieldLabel({ className, ...props }: React.ComponentProps<typeof Label>) {
  return <Label data-slot="field-label" className={className} {...props} />;
}

/** Title of a horizontal field row: sans 14/600. */
function FieldTitle({ className, ...props }: React.ComponentProps<typeof Label>) {
  return (
    <Label data-slot="field-title" className={cn("text-sm leading-snug", className)} {...props} />
  );
}

function FieldDescription({ className, ...props }: React.ComponentProps<"p">) {
  return (
    <p
      data-slot="field-description"
      className={cn("text-xs text-muted-foreground", className)}
      {...props}
    />
  );
}

/** Error text under the control. Always rendered so the live region exists before an error. */
function FieldError({ className, children, ...props }: React.ComponentProps<"p">) {
  return (
    <p
      data-slot="field-error"
      aria-live="polite"
      className={cn("text-xs font-medium text-destructive empty:hidden", className)}
      {...props}
    >
      {children}
    </p>
  );
}

export {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldRow,
  FieldSet,
  FieldTitle,
};
