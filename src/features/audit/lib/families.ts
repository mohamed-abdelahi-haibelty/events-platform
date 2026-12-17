/**
 * The sensitive-action log, grouped as the administrator searches it. Every action
 * name written through `writeAudit` that the log viewer describes is listed exactly
 * once; an action outside these families still appears in the unfiltered log.
 */
export const AUDIT_FAMILIES = {
  exports: [
    "registrants.exported",
    "report.exported",
    "data_request.downloaded",
    "audit_log.exported",
  ],
  manual_validations: [
    "check_in.manual",
    "check_in.walk_in",
    "registration.walk_in",
    "check_in.duplicate",
    "check_in.undone",
    "check_in.removed",
  ],
  role_changes: [
    "account.admin_promoted",
    "account.admin_revoked",
    "account.suspended",
    "account.reactivated",
  ],
  moderation: [
    "organizer.approved",
    "organizer.rejected",
    "organizer.suspended",
    "organizer.reinstated",
    "organizer.name_change_refused",
    "event.published",
    "event.returned",
    "event.unpublished",
    "event.recheck_confirmed",
    "claim.approved",
    "claim.rejected",
    "claim.superseded",
  ],
  options: [
    // `quoted` and `paid`: rows written before quotes left the platform (2026-12).
    "option_request.quoted",
    "option_request.paid",
    "option_request.activated",
    "option_request.deactivated",
    "option_request.cancelled",
    "option_request.contacted",
    "option_request.deal_updated",
  ],
  data_requests: [
    "data_request.created",
    "data_request.started",
    "data_request.closed",
    "data_request.data_viewed",
    "data_request.snapshot_corrected",
    "account.deactivated",
    "account.erased",
  ],
  documents: ["organizer_document.viewed", "claim_evidence.viewed", "option_invoice.viewed"],
  templates: [
    "card_template.created",
    "card_template.edited",
    "card_template.created_from_artwork",
    "card_template.sent_for_review",
    "card_template.changes_requested",
    "card_template.approved",
    "card_template.assigned",
    "card_template.resend_requested",
    "card_template.duplicated",
    "card_template.restored",
    "card_template.unassigned",
    "card_template.review_withdrawn",
    "card_artwork.submitted",
    "card_artwork.replaced",
    "card_artwork.withdrawn",
  ],
  scan_agents: ["scan_agent.invited", "scan_agent.reinvited", "scan_agent.revoked"],
} as const;

export type AuditFamily = keyof typeof AUDIT_FAMILIES;
export const AUDIT_FAMILY_KEYS = Object.keys(AUDIT_FAMILIES) as AuditFamily[];

/** Recorded actions that are not sensitive but still shown, translated, in the log. */
export const OTHER_AUDIT_ACTIONS = [
  "event.submitted",
  "event.submission_withdrawn",
  "event.cancelled",
  "event.duplicated",
  "event.draft_deleted",
  "event.dates_changed",
  "event.venue_changed",
  "event.seeded",
  "event.claimed",
  "event.button_changed",
  "claim.submitted",
  "organizer.application_submitted",
  "organizer.application_resubmitted",
  "organizer.renamed",
  "organizer.name_change_requested",
  "support_request.created",
  "support_request.status_changed",
  "support_request.assigned",
  "support_request.follow_up_set",
  "support_request.internal_notes_updated",
  "support_request.public_note_updated",
  "taxonomy.created",
  "taxonomy.updated",
  "taxonomy.deleted",
  "taxonomy.merged",
] as const;

export type AuditAction =
  (typeof AUDIT_FAMILIES)[AuditFamily][number] | (typeof OTHER_AUDIT_ACTIONS)[number];

const KNOWN = new Set<string>([...Object.values(AUDIT_FAMILIES).flat(), ...OTHER_AUDIT_ACTIONS]);

export function isKnownAuditAction(action: string): action is AuditAction {
  return KNOWN.has(action);
}

export function familyOf(action: string): AuditFamily | null {
  for (const family of AUDIT_FAMILY_KEYS)
    if ((AUDIT_FAMILIES[family] as readonly string[]).includes(action)) return family;
  return null;
}
