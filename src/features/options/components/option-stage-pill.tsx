import { CheckIcon, ClockIcon } from "lucide-react";

import { cn } from "@/lib/utils";

import type { OptionStage } from "../lib/status";

const STAGE_STYLE: Record<OptionStage, { className: string; icon: typeof CheckIcon | null }> = {
  available: { className: "bg-card text-foreground", icon: null },
  pending: {
    className: "bg-card text-foreground shadow-[inset_0_0_0_1.5px_var(--warning)]",
    icon: ClockIcon,
  },
  active: { className: "bg-brand-green text-white", icon: CheckIcon },
};

/** Where one option stands for one event, as a small pill (organizer screens). */
export function OptionStagePill({
  stage,
  label,
  className,
}: {
  stage: OptionStage;
  label: string;
  className?: string;
}) {
  const { className: tone, icon: Icon } = STAGE_STYLE[stage];
  return (
    <span
      data-stage={stage}
      className={cn(
        "inline-flex h-7 shrink-0 items-center gap-1 rounded-full px-2.5 text-xs font-bold",
        tone,
        className,
      )}
    >
      {Icon ? <Icon aria-hidden className="size-3.5 stroke-[2.6]" /> : null}
      {label}
    </span>
  );
}
