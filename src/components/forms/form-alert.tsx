import { CircleAlertIcon } from "lucide-react";

import { cn } from "@/lib/utils";

/**
 * The form-level error region, placed above the submit button. The live region is
 * always in the document so the message is announced when it appears; while empty it
 * takes no space in the form's layout.
 */
export function FormAlert({
  message,
  className,
}: {
  message: string | undefined;
  className?: string;
}) {
  return (
    <div role="alert" aria-live="assertive" className={cn("empty:hidden", className)}>
      {message ? (
        <p className="flex items-start gap-2.5 rounded-md bg-destructive px-3.5 py-3 text-small font-medium text-destructive-foreground">
          <CircleAlertIcon aria-hidden className="mt-0.5 size-4.5 shrink-0" />
          {message}
        </p>
      ) : null}
    </div>
  );
}
