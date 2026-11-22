import "server-only";

import { getTranslations } from "next-intl/server";

import type { Locale } from "@/lib/config";

import type { AgeBand } from "./lib/breakdown";

/** Age band names in `locale` (literal keys, so the translation check sees them). */
export async function getAgeBandLabels(locale: Locale): Promise<Record<AgeBand, string>> {
  const t = await getTranslations({ locale, namespace: "report" });
  return {
    under18: t("breakdown.ageBands.under18"),
    "18to24": t("breakdown.ageBands.18to24"),
    "25to34": t("breakdown.ageBands.25to34"),
    "35to44": t("breakdown.ageBands.35to44"),
    "45to54": t("breakdown.ageBands.45to54"),
    "55to64": t("breakdown.ageBands.55to64"),
    "65plus": t("breakdown.ageBands.65plus"),
  };
}
