import "server-only";

import { getTranslations } from "next-intl/server";

import type { Locale } from "@/lib/config";

import type { ExportLabels } from "./registrant-export";

/** Column headers and cell words of the registrant list and exports, in `locale`. */
export async function getRegistrantLabels(locale: Locale): Promise<ExportLabels> {
  const t = await getTranslations({ locale, namespace: "registrants" });
  return {
    columns: {
      name: t("columns.name"),
      registered_at: t("columns.registeredAt"),
      status: t("columns.status"),
      source: t("columns.source"),
      check_in: t("columns.checkIn"),
      "profile:email": t("columns.email"),
      "profile:phone": t("columns.phone"),
      "profile:city": t("columns.city"),
      "profile:birth_date": t("columns.birthDate"),
    },
    cells: {
      status: { confirmed: t("status.confirmed"), cancelled: t("status.cancelled") },
      source: { online: t("source.online"), walk_in: t("source.walkIn") },
      checkInPending: t("checkInPending"),
    },
    sheetName: t("export.sheetName"),
  };
}
