import { describe, expect, test } from "vitest";

import { AUDIT_FAMILIES, AUDIT_FAMILY_KEYS, OTHER_AUDIT_ACTIONS, familyOf } from "./families";

describe("audit families", () => {
  test("each action belongs to one family at most", () => {
    const all = [...Object.values(AUDIT_FAMILIES).flat(), ...OTHER_AUDIT_ACTIONS];
    expect(new Set(all).size).toBe(all.length);
  });

  test("the log's always-logged list (security-privacy) maps to a family", () => {
    // Registrant exports; manual check-ins and walk-ins; role changes; suspensions and
    // reactivations; organizer decisions; moderation; claim decisions; quotes and
    // activations; template approvals; scan-agent grants/revocations; data-request
    // changes; private-document views.
    expect(
      [
        "registrants.exported",
        "check_in.manual",
        "check_in.walk_in",
        "account.admin_promoted",
        "account.suspended",
        "account.reactivated",
        "organizer.approved",
        "event.published",
        "claim.approved",
        "option_request.quoted",
        "option_request.activated",
        "card_template.approved",
        "scan_agent.invited",
        "scan_agent.revoked",
        "data_request.started",
        "organizer_document.viewed",
      ].map(familyOf),
    ).toEqual([
      "exports",
      "manual_validations",
      "manual_validations",
      "role_changes",
      "role_changes",
      "role_changes",
      "moderation",
      "moderation",
      "moderation",
      "options",
      "options",
      "templates",
      "scan_agents",
      "scan_agents",
      "data_requests",
      "documents",
    ]);
  });

  test("non-sensitive actions have no family; every family is listed", () => {
    expect(familyOf("event.submitted")).toBeNull();
    expect(familyOf("unknown.action")).toBeNull();
    expect(AUDIT_FAMILY_KEYS).toHaveLength(9);
  });
});
