"use client";

import { CircleCheckIcon } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";

/**
 * What an administrator's action just did, at the top of the page that shows the new
 * state. It takes the focus, so it is read out and the keyboard does not fall back to
 * the top of the document when the form that was used is gone. Give it a `key` that
 * changes with each action.
 */
export function OutcomeNotice({ message, children }: { message: string; children?: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => ref.current?.focus(), []);
  return (
    <div
      ref={ref}
      role="status"
      tabIndex={-1}
      data-testid="outcome"
      className="flex scroll-mt-4 flex-wrap items-center gap-x-4 gap-y-1 rounded-lg bg-success px-4 py-3 text-success-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
    >
      <p className="flex min-w-0 flex-1 items-center gap-2 text-sm font-bold">
        <CircleCheckIcon aria-hidden className="size-5 shrink-0" />
        {message}
      </p>
      {children}
    </div>
  );
}
