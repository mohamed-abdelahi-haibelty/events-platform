import "server-only";

import { getTranslations } from "next-intl/server";

import type { Status } from "@/components/status-badge";

import type { SupportKind, SupportStatus } from "../lib/status";

/** How each pipeline state looks as a badge (the label says the exact state). */
export const SUPPORT_BADGE: Record<SupportStatus, Status> = {
  new: "pending",
  // Still open: only a won request is green.
  contacted: "in_progress",
  proposal_sent: "in_progress",
  won: "approved",
  lost: "rejected",
  closed: "archived",
};

/** Kind and status names, shared by the organizer and admin screens. */
export async function getSupportLabels() {
  const t = await getTranslations("support");
  const kinds: Record<SupportKind, string> = {
    communication: t("kinds.communication"),
    organization: t("kinds.organization"),
    sponsorship: t("kinds.sponsorship"),
    other: t("kinds.other"),
  };
  const statuses: Record<SupportStatus, string> = {
    new: t("statuses.new"),
    contacted: t("statuses.contacted"),
    proposal_sent: t("statuses.proposal_sent"),
    won: t("statuses.won"),
    lost: t("statuses.lost"),
    closed: t("statuses.closed"),
  };
  return { kinds, statuses };
}
