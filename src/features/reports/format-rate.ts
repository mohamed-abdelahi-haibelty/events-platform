import { getTranslations } from "next-intl/server";

import type { getAppFormatter } from "@/lib/i18n/format";

import { displayedRate } from "./lib/attendance";

/**
 * Formats attendance rates as whole percents, "under 1 %" and "over 99 %" included
 * (see `displayedRate`); `empty` stands for a rate that cannot be computed yet.
 */
export async function getRateFormatter(format: ReturnType<typeof getAppFormatter>) {
  const t = await getTranslations("common");
  return (rate: number | null, empty: string) => {
    if (rate === null) return empty;
    const shown = displayedRate(rate);
    const value = format.number(shown.value, "percent");
    if (shown.bound === "below") return t("below", { value });
    if (shown.bound === "above") return t("above", { value });
    return value;
  };
}
