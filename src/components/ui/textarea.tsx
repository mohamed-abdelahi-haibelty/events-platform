import { cn } from "@/lib/utils";
import type * as React from "react";

import { fieldControlClasses } from "@/components/ui/input";

function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return (
    <textarea
      data-slot="textarea"
      className={cn("field-sizing-content min-h-24 py-3", fieldControlClasses, className)}
      {...props}
    />
  );
}

export { Textarea };
