import { cn } from "@/lib/utils";
import type * as React from "react";

import { Logo } from "@/components/logo";
import { Card } from "@/components/ui/card";

type EmptyStateProps = {
  /** One sentence. */
  message: string;
  /** One action, usually a secondary button. */
  action?: React.ReactNode;
  className?: string;
};

/** White tile, centred: the idle mascot (64px), one sentence, one action. */
export function EmptyState({ message, action, className }: EmptyStateProps) {
  return (
    <Card span="full" className={cn("items-center gap-4 px-6 py-8 text-center", className)}>
      <Logo size={64} motion="idle" />
      <p className="max-w-xs text-body font-semibold">{message}</p>
      {action}
    </Card>
  );
}
