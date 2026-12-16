import "server-only";

import { getLocale, getTranslations } from "next-intl/server";

import type { Status } from "@/components/status-badge";
import type { Locale } from "@/lib/config";

import type { DataRequestKind, DataRequestStatus } from "../lib/requests";

/** Badge tone of each request status, shared by the account and admin screens. */
export const DATA_REQUEST_BADGE: Record<DataRequestStatus, Status> = {
  open: "pending",
  in_progress: "in_progress",
  closed: "archived",
};

/** Kind and status names in `locale` (the request locale when omitted). */
export async function getDataRequestLabels(locale?: Locale) {
  const t = await getTranslations({
    locale: locale ?? ((await getLocale()) as Locale),
    namespace: "privacy",
  });
  return {
    kinds: {
      access: t("kinds.access"),
      rectification: t("kinds.rectification"),
      deletion: t("kinds.deletion"),
    } satisfies Record<DataRequestKind, string>,
    statuses: {
      open: t("statuses.open"),
      in_progress: t("statuses.in_progress"),
      closed: t("statuses.closed"),
    } satisfies Record<DataRequestStatus, string>,
  };
}
