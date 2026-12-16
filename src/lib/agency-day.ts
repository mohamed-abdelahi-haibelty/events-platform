import { TZDate } from "@date-fns/tz";
import { format } from "date-fns";

import { DEFAULT_TIME_ZONE } from "./config";

/** Today in the agency's time zone (`yyyy-MM-dd`). */
export function agencyToday(now: Date = new Date()): string {
  return format(new TZDate(now, DEFAULT_TIME_ZONE), "yyyy-MM-dd");
}
