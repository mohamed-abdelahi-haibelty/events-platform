import { cn } from "@/lib/utils";

import { Card } from "@/components/ui/card";

type StatProps = {
  label: string;
  /** Already formatted with the locale's number formatter. */
  value: string;
  /** Optional change line, e.g. "+12 cette semaine". */
  delta?: string;
  /** Extra classes for the change line (e.g. `hidden lg:block` for desktop only). */
  deltaClassName?: string;
  tone?: "primary" | "lime" | "default";
  span?: 1 | 2;
  /** Workspace dashboards on desktop: 13 px label, 32 px figure, 16 px padding. */
  workspace?: boolean;
  /** From `lg`, the ink tile of a desktop mockup whose phone design uses another tone. */
  desktopInk?: boolean;
  className?: string;
};

/** A key figure: ink, lime or white tile, label 12/600, number `text-stat` in tabular figures. */
export function Stat({
  label,
  value,
  delta,
  deltaClassName,
  tone = "primary",
  span = 1,
  workspace = false,
  desktopInk = false,
  className,
}: StatProps) {
  const isPrimary = tone === "primary";
  return (
    <Card
      tone={tone}
      span={span}
      className={cn(
        "gap-1 px-4 py-3.5",
        workspace && "lg:gap-0.5 lg:py-4",
        desktopInk && "lg:bg-primary lg:text-primary-foreground",
        className,
      )}
    >
      <p
        className={cn(
          "text-xs font-semibold",
          isPrimary ? "text-on-primary-muted" : "text-foreground",
          workspace && "lg:text-small lg:font-semibold",
          workspace && tone === "default" && "lg:text-muted-foreground",
          desktopInk && "lg:text-on-primary-muted",
        )}
      >
        {label}
      </p>
      <p className={cn("font-display text-stat tabular-nums", workspace && "lg:text-[32px]")}>
        {value}
      </p>
      {delta ? (
        <p
          className={cn(
            "text-xs font-semibold",
            isPrimary ? "text-brand-lime" : "text-foreground",
            desktopInk && "lg:text-brand-lime",
            deltaClassName,
          )}
        >
          {delta}
        </p>
      ) : null}
    </Card>
  );
}
