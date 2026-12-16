import { cn } from "@/lib/utils";
import type * as React from "react";

type PageHeaderProps = {
  title: string;
  /** Size overrides for the H1 (font size only, so the language's line height stays). */
  titleClassName?: string;
  /** Optional action on the end side (a button or a link styled as one). */
  action?: React.ReactNode;
  className?: string;
};

/** The page's single H1 (`text-h1`), with an optional action on the end side. */
export function PageHeader({ title, titleClassName, action, className }: PageHeaderProps) {
  return (
    <header className={cn("flex items-center justify-between gap-3", className)}>
      <h1 className={cn("font-display text-h1 text-balance", titleClassName)}>{title}</h1>
      {action ? <div className="shrink-0">{action}</div> : null}
    </header>
  );
}
