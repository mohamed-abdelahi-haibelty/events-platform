import { cn } from "@/lib/utils";

import { Card } from "@/components/ui/card";

type StatProps = {
  label: string;
  /** Already formatted with the locale's number formatter. */
  value: string;
  /** Optional change line, e.g. "+12 cette semaine". */
  delta?: string;
  tone?: "primary" | "lime";
  span?: 1 | 2;
  className?: string;
};

/** A key figure: ink or lime tile, label 12/600, number `text-stat` in tabular figures. */
export function Stat({ label, value, delta, tone = "primary", span = 1, className }: StatProps) {
  const isPrimary = tone === "primary";
  return (
    <Card tone={tone} span={span} className={cn("gap-1 px-4 py-3.5", className)}>
      <p
        className={cn(
          "text-xs font-semibold",
          isPrimary ? "text-on-primary-muted" : "text-foreground",
        )}
      >
        {label}
      </p>
      <p className="font-display text-stat tabular-nums">{value}</p>
      {delta ? (
        <p
          className={cn("text-xs font-semibold", isPrimary ? "text-brand-lime" : "text-foreground")}
        >
          {delta}
        </p>
      ) : null}
    </Card>
  );
}
