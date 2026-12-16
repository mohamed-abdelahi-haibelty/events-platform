import "server-only";

import { getTranslations } from "next-intl/server";

import type { CallOutcome } from "../lib/calls";

/** Words only the agency sees: what came of a call, how an option was paid. */
export async function getAdminOptionLabels() {
  const t = await getTranslations("adminOptions");
  const outcomes: Record<CallOutcome, string> = {
    no_answer: t("calls.no_answer"),
    call_back: t("calls.call_back"),
    awaiting_payment: t("calls.awaiting_payment"),
    note: t("calls.note"),
  };
  const methods: Record<string, string> = {
    bankily: t("methods.bankily"),
    cash: t("methods.cash"),
    transfer: t("methods.transfer"),
  };
  return {
    outcomes,
    methods,
    /** A stored code in words; anything typed by hand as it is. */
    method: (stored: string) => methods[stored] ?? stored,
  };
}
