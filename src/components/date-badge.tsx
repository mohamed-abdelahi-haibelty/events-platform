import { cn } from "@/lib/utils";

type DateBadgeProps = {
  /** Day of the month, already formatted ("14"), or a range of days ("14–20"). */
  day: string;
  /** Short month, already formatted ("nov."); shown in capitals. */
  month: string;
  className?: string;
  /**
   * From `lg`: on the home grid 68×74 with a 28 px day (`featured`) or 52×56 (`compact`);
   * on the event page's registration tile 64×70 with a 28 px day (`panel`).
   */
  desktopSize?: "featured" | "compact" | "panel";
  /** Hide from assistive technology when the full date is also given as text. */
  "aria-hidden"?: boolean;
};

/** 56×60 lime tile: the day in display 22/800, the month in caps 11/700. */
export function DateBadge({
  day,
  month,
  className,
  desktopSize,
  "aria-hidden": ariaHidden,
}: DateBadgeProps) {
  return (
    <span
      aria-hidden={ariaHidden}
      className={cn(
        "flex h-15 w-14 shrink-0 flex-col items-center justify-center rounded-sm bg-brand-lime text-foreground",
        desktopSize === "featured" && "lg:h-18.5 lg:w-17 lg:rounded-md",
        desktopSize === "compact" && "lg:h-14 lg:w-13",
        desktopSize === "panel" && "lg:h-17.5 lg:w-16 lg:rounded-md",
        className,
      )}
    >
      <span
        className={cn(
          "font-display text-[22px] leading-none font-extrabold tabular-nums",
          (desktopSize === "featured" || desktopSize === "panel") && "lg:text-[28px]",
          desktopSize === "compact" && "lg:text-xl",
          // A range of days is five characters wide: one size down, on one line.
          day.length > 2 && "text-[15px] whitespace-nowrap",
          day.length > 2 && (desktopSize === "compact" ? "lg:text-[15px]" : "lg:text-lg"),
        )}
      >
        {day}
      </span>
      <span
        className={cn(
          "text-caption font-bold uppercase",
          (desktopSize === "featured" || desktopSize === "panel") && "lg:text-xs",
        )}
      >
        {month}
      </span>
    </span>
  );
}
