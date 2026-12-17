import { cn } from "@/lib/utils";

/** The scanner's camera / manual switch: one even row of two segments at 360 px. */
export const modeTabsClass = "grid grid-cols-2 gap-1 rounded-full bg-card p-1";

export function modeTabClass(active: boolean) {
  return cn(
    "inline-flex h-11 min-w-0 items-center justify-center rounded-full px-2 text-center text-sm font-bold outline-none focus-visible:ring-2 focus-visible:ring-ring",
    active ? "bg-primary text-primary-foreground" : "text-foreground",
  );
}
