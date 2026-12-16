import "server-only";

import { getTranslations } from "next-intl/server";

import type { Status } from "@/components/status-badge";
import type { Locale } from "@/lib/config";
import { getAppFormatter } from "@/lib/i18n/format";

import type { OptionHistoryEntry } from "../queries";
import type { OptionStatus, PaidOption } from "../lib/status";

/** How each request state looks as a badge (the label says the exact step). */
export const OPTION_BADGE: Record<OptionStatus, Status> = {
  requested: "pending",
  quoted: "pending",
  accepted: "confirmed",
  paid: "confirmed",
  active: "approved",
  declined: "rejected",
  cancelled: "cancelled",
  deactivated: "archived",
};

/** Option names, state names and history lines, shared by the organizer and admin screens. */
export async function getOptionLabels(locale: Locale) {
  const t = await getTranslations("options");
  const names: Record<PaidOption, string> = {
    qr_scan: t("names.qrScan"),
    custom_card: t("names.customCard"),
  };
  const statuses: Record<OptionStatus, string> = {
    requested: t("statuses.requested"),
    quoted: t("statuses.quoted"),
    accepted: t("statuses.accepted"),
    paid: t("statuses.paid"),
    active: t("statuses.active"),
    declined: t("statuses.declined"),
    cancelled: t("statuses.cancelled"),
    deactivated: t("statuses.deactivated"),
  };
  const steps: Record<OptionStatus, string> = {
    requested: t("history.requested"),
    quoted: t("history.quoted"),
    accepted: t("history.accepted"),
    paid: t("history.paid"),
    active: t("history.active"),
    declined: t("history.declined"),
    cancelled: t("history.cancelled"),
    deactivated: t("history.deactivated"),
  };
  const format = getAppFormatter({ locale });
  // Whole amounts without decimals. Show it in a `<bdi>`, never a forced `dir="ltr"`: an
  // Arabic currency is written right to left and would be scrambled.
  const amount = (minor: number, currency: string) =>
    format.number(minor / 100, {
      style: "currency",
      currency,
      numberingSystem: "latn",
      minimumFractionDigits: minor % 100 === 0 ? 0 : 2,
      maximumFractionDigits: 2,
    });
  // A calendar date (validity, payment): noon UTC keeps the same day in every zone.
  const day = (isoDate: string) =>
    getAppFormatter({ locale, timeZone: "UTC" }).dateTime(
      new Date(`${isoDate}T12:00:00Z`),
      "eventCardDate",
    );
  /** Organizers see "the agency" for administrators' steps; administrators see names. */
  const timeline = (entries: readonly OptionHistoryEntry[], viewer: "organizer" | "admin") =>
    entries.map((entry) => ({
      id: entry.id,
      label:
        entry.from === "quoted" && entry.to === "quoted" ? t("history.requoted") : steps[entry.to],
      actor:
        entry.actorRole === "admin" && viewer === "organizer"
          ? t("history.agency")
          : entry.actorName,
      at: entry.at.toISOString(),
      atLabel: format.dateTime(entry.at, "adminDateTime"),
      reason: entry.note,
    }));
  return { names, statuses, amount, day, timeline };
}
export type OptionLabels = Awaited<ReturnType<typeof getOptionLabels>>;
