import "server-only";

import { getTranslations } from "next-intl/server";

import type { Locale } from "@/lib/config";
import type { Href } from "@/lib/i18n/navigation";

import type { AuditAction, AuditFamily } from "../lib/families";
import type { AuditEntityType } from "../lib/filters";
import type { AuditEntry } from "../queries";

function labelFor(labels: Readonly<Record<string, string>>, key: string) {
  return Object.hasOwn(labels, key) ? labels[key] : undefined;
}

/** The administrator page of an entry's entity, when there is one. */
export function entityHref(entry: Pick<AuditEntry, "entityType" | "entityId">): Href | null {
  const params = { id: entry.entityId };
  switch (entry.entityType) {
    case "event":
      return { pathname: "/admin/moderation/[id]", params };
    case "organizer":
      return { pathname: "/admin/organizers/[id]", params };
    case "user":
      return { pathname: "/admin/accounts/[id]", params };
    case "event_claim":
      return { pathname: "/admin/claims/[id]", params };
    case "option_request":
      return { pathname: "/admin/options/[id]", params };
    case "data_request":
      return { pathname: "/admin/data-requests/[id]", params };
    case "support_request":
      return { pathname: "/admin/support/[id]", params };
    default:
      return null;
  }
}

/**
 * Translated wording of log entries: "Exported 214 registrants of 'Forum X' as Excel".
 * Exports carry their count and format; other actions are named, their item shown apart.
 */
export async function getAuditWording(locale: Locale) {
  const t = await getTranslations({ locale, namespace: "auditLog" });
  const formats = { csv: t("formats.csv"), xlsx: t("formats.xlsx"), pdf: t("formats.pdf") };
  const roles: Record<string, string> = {
    user: t("roles.user"),
    admin: t("roles.admin"),
    system: t("roles.system"),
  };

  const families = {
    exports: t("families.exports"),
    manual_validations: t("families.manual_validations"),
    role_changes: t("families.role_changes"),
    moderation: t("families.moderation"),
    options: t("families.options"),
    data_requests: t("families.data_requests"),
    documents: t("families.documents"),
    templates: t("families.templates"),
    scan_agents: t("families.scan_agents"),
  } satisfies Record<AuditFamily, string>;

  const entityTypes = {
    event: t("entityTypes.event"),
    organizer: t("entityTypes.organizer"),
    user: t("entityTypes.user"),
    registration: t("entityTypes.registration"),
    check_in: t("entityTypes.check_in"),
    event_staff: t("entityTypes.event_staff"),
    event_claim: t("entityTypes.event_claim"),
    option_request: t("entityTypes.option_request"),
    card_template: t("entityTypes.card_template"),
    card_artwork_submission: t("entityTypes.card_artwork_submission"),
    data_request: t("entityTypes.data_request"),
    support_request: t("entityTypes.support_request"),
    organizer_document: t("entityTypes.organizer_document"),
    domain: t("entityTypes.domain"),
    event_type: t("entityTypes.event_type"),
    city: t("entityTypes.city"),
  } satisfies Record<AuditEntityType, string>;

  const actions = {
    "data_request.downloaded": t("actions.data_request.downloaded"),
    "data_request.created": t("actions.data_request.created"),
    "data_request.started": t("actions.data_request.started"),
    "data_request.closed": t("actions.data_request.closed"),
    "data_request.data_viewed": t("actions.data_request.data_viewed"),
    "data_request.snapshot_corrected": t("actions.data_request.snapshot_corrected"),
    "check_in.manual": t("actions.check_in.manual"),
    "check_in.walk_in": t("actions.check_in.walk_in"),
    "check_in.duplicate": t("actions.check_in.duplicate"),
    "check_in.undone": t("actions.check_in.undone"),
    "check_in.removed": t("actions.check_in.removed"),
    "registration.walk_in": t("actions.registration.walk_in"),
    "account.admin_promoted": t("actions.account.admin_promoted"),
    "account.admin_revoked": t("actions.account.admin_revoked"),
    "account.suspended": t("actions.account.suspended"),
    "account.reactivated": t("actions.account.reactivated"),
    "account.deactivated": t("actions.account.deactivated"),
    "account.erased": t("actions.account.erased"),
    "organizer.approved": t("actions.organizer.approved"),
    "organizer.rejected": t("actions.organizer.rejected"),
    "organizer.suspended": t("actions.organizer.suspended"),
    "organizer.reinstated": t("actions.organizer.reinstated"),
    "organizer.application_submitted": t("actions.organizer.application_submitted"),
    "organizer.application_resubmitted": t("actions.organizer.application_resubmitted"),
    "organizer.renamed": t("actions.organizer.renamed"),
    "organizer.name_change_requested": t("actions.organizer.name_change_requested"),
    "organizer.name_change_refused": t("actions.organizer.name_change_refused"),
    "event.published": t("actions.event.published"),
    "event.returned": t("actions.event.returned"),
    "event.unpublished": t("actions.event.unpublished"),
    "event.recheck_confirmed": t("actions.event.recheck_confirmed"),
    "event.submitted": t("actions.event.submitted"),
    "event.submission_withdrawn": t("actions.event.submission_withdrawn"),
    "event.cancelled": t("actions.event.cancelled"),
    "event.duplicated": t("actions.event.duplicated"),
    "event.draft_deleted": t("actions.event.draft_deleted"),
    "event.dates_changed": t("actions.event.dates_changed"),
    "event.venue_changed": t("actions.event.venue_changed"),
    "event.seeded": t("actions.event.seeded"),
    "event.claimed": t("actions.event.claimed"),
    "event.button_changed": t("actions.event.button_changed"),
    "claim.approved": t("actions.claim.approved"),
    "claim.rejected": t("actions.claim.rejected"),
    "claim.superseded": t("actions.claim.superseded"),
    "claim.submitted": t("actions.claim.submitted"),
    "option_request.quoted": t("actions.option_request.quoted"),
    "option_request.paid": t("actions.option_request.paid"),
    "option_request.activated": t("actions.option_request.activated"),
    "option_request.deactivated": t("actions.option_request.deactivated"),
    "option_request.cancelled": t("actions.option_request.cancelled"),
    "option_request.contacted": t("actions.option_request.contacted"),
    "option_request.deal_updated": t("actions.option_request.deal_updated"),
    "organizer_document.viewed": t("actions.organizer_document.viewed"),
    "claim_evidence.viewed": t("actions.claim_evidence.viewed"),
    "option_invoice.viewed": t("actions.option_invoice.viewed"),
    "card_template.created": t("actions.card_template.created"),
    "card_template.edited": t("actions.card_template.edited"),
    "card_template.created_from_artwork": t("actions.card_template.created_from_artwork"),
    "card_template.sent_for_review": t("actions.card_template.sent_for_review"),
    "card_template.changes_requested": t("actions.card_template.changes_requested"),
    "card_template.approved": t("actions.card_template.approved"),
    "card_template.assigned": t("actions.card_template.assigned"),
    "card_template.resend_requested": t("actions.card_template.resend_requested"),
    "card_template.duplicated": t("actions.card_template.duplicated"),
    "card_template.restored": t("actions.card_template.restored"),
    "card_template.unassigned": t("actions.card_template.unassigned"),
    "card_template.review_withdrawn": t("actions.card_template.review_withdrawn"),
    "card_artwork.submitted": t("actions.card_artwork.submitted"),
    "card_artwork.replaced": t("actions.card_artwork.replaced"),
    "card_artwork.withdrawn": t("actions.card_artwork.withdrawn"),
    "scan_agent.invited": t("actions.scan_agent.invited"),
    "scan_agent.reinvited": t("actions.scan_agent.reinvited"),
    "scan_agent.revoked": t("actions.scan_agent.revoked"),
    "support_request.created": t("actions.support_request.created"),
    "support_request.status_changed": t("actions.support_request.status_changed"),
    "support_request.assigned": t("actions.support_request.assigned"),
    "support_request.follow_up_set": t("actions.support_request.follow_up_set"),
    "support_request.internal_notes_updated": t("actions.support_request.internal_notes_updated"),
    "support_request.public_note_updated": t("actions.support_request.public_note_updated"),
    "taxonomy.created": t("actions.taxonomy.created"),
    "taxonomy.updated": t("actions.taxonomy.updated"),
    "taxonomy.deleted": t("actions.taxonomy.deleted"),
    "taxonomy.merged": t("actions.taxonomy.merged"),
  } satisfies Record<
    Exclude<AuditAction, "registrants.exported" | "report.exported" | "audit_log.exported">,
    string
  >;

  const entityType = (type: string) => labelFor(entityTypes, type) ?? type;
  const entity = (entry: AuditEntry) => entry.entityLabel ?? entityType(entry.entityType);
  const format = (entry: AuditEntry) =>
    entry.metadata.format ? formats[entry.metadata.format] : formats.csv;

  function describe(entry: AuditEntry): string {
    const count = entry.metadata.count ?? 0;
    switch (entry.action) {
      case "registrants.exported":
        return t("exports.registrants", { count, entity: entity(entry), format: format(entry) });
      case "report.exported":
        return t("exports.report", { entity: entity(entry), format: format(entry) });
      case "audit_log.exported":
        return t("exports.auditLog", { count });
      default:
        return labelFor(actions, entry.action) ?? t("unknownAction", { action: entry.action });
    }
  }

  const actor = (entry: AuditEntry) =>
    entry.actorRole === "system"
      ? t("system")
      : (entry.actorName ?? (entry.actorId ? t("deletedActor") : t("system")));

  return {
    describe,
    families,
    formats,
    actor,
    entity,
    entityType,
    role: (entry: AuditEntry) => roles[entry.actorRole] ?? entry.actorRole,
  };
}
