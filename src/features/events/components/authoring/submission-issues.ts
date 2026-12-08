import { getTranslations } from "next-intl/server";

import type { SubmissionIssue } from "../../lib/submission";
import type { EditorStep } from "../../schemas";

/** The step where each missing element is entered. */
export const ISSUE_STEP: Record<SubmissionIssue, EditorStep> = {
  missing_title: "basics",
  missing_summary: "basics",
  missing_description: "basics",
  missing_domain: "basics",
  missing_type: "basics",
  duplicate_locale: "basics",
  invalid_input: "basics",
  missing_city: "schedule",
  missing_venue: "schedule",
  starts_in_past: "schedule",
  event_date_order: "schedule",
  invalid_timezone: "schedule",
  event_days_mismatch: "schedule",
  day_outside_event: "schedule",
  day_date_order: "schedule",
  day_local_date_mismatch: "schedule",
  paid_capacity_required: "registration",
  capacity_below_count: "registration",
  registration_after_end: "registration",
  registration_date_order: "registration",
  external_url_required: "registration",
  invalid_cta_url: "registration",
  missing_sponsor_contact: "sponsors",
};

export async function issueLabels(): Promise<Record<SubmissionIssue, string>> {
  const t = await getTranslations("eventEditor.issues");
  return {
    missing_title: t("missing_title"),
    missing_summary: t("missing_summary"),
    missing_description: t("missing_description"),
    missing_domain: t("missing_domain"),
    missing_type: t("missing_type"),
    duplicate_locale: t("invalid"),
    invalid_input: t("invalid"),
    missing_city: t("missing_city"),
    missing_venue: t("missing_venue"),
    starts_in_past: t("starts_in_past"),
    event_date_order: t("dates"),
    invalid_timezone: t("dates"),
    event_days_mismatch: t("dates"),
    day_outside_event: t("dates"),
    day_date_order: t("dates"),
    day_local_date_mismatch: t("dates"),
    paid_capacity_required: t("paid_capacity_required"),
    capacity_below_count: t("capacity_below_count"),
    registration_after_end: t("registration_after_end"),
    registration_date_order: t("registration_date_order"),
    external_url_required: t("invalid"),
    invalid_cta_url: t("invalid"),
    missing_sponsor_contact: t("missing_sponsor_contact"),
  };
}
