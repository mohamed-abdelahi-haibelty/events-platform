import { cn } from "@/lib/utils";

type DateBadgeProps = {
  /** Day of the month, already formatted ("14"). */
  day: string;
  /** Short month, already formatted ("nov."); shown in capitals. */
  month: string;
  className?: string;
};

/** 56×60 lime tile: the day in display 22/800, the month in caps 11/700. */
export function DateBadge({ day, month, className }: DateBadgeProps) {
  return (
    <span
      className={cn(
        "flex h-15 w-14 shrink-0 flex-col items-center justify-center rounded-sm bg-brand-lime text-foreground",
        className,
      )}
    >
      <span className="font-display text-[22px] leading-none font-extrabold tabular-nums">
        {day}
      </span>
      <span className="text-caption font-bold uppercase">{month}</span>
    </span>
  );
}
