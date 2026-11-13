import { expect, test } from "vitest";
import { can, type Capability } from "./permissions";

const matrix: [Capability, boolean, boolean, boolean][] = [
  ["browse_events", true, true, true],
  ["send_sponsor_inquiry", true, true, true],
  ["manage_own_registrations", false, true, true],
  ["edit_seeded_events", false, false, true],
  ["edit_organizer_events", false, false, false],
  ["read_registrants", false, false, false],
  ["export_registrants", false, false, false],
  ["check_in", false, false, false],
  ["manage_scan_agents", false, false, false],
  ["request_options_support", false, false, false],
  ["verify_moderate_activate", false, false, true],
  ["manage_taxonomy_accounts_requests", false, false, true],
  ["read_audit_dashboard", false, false, true],
];
for (const [capability, visitor, participant, admin] of matrix) {
  for (const [role, expected] of [
    ["visitor", visitor],
    ["user", participant],
    ["admin", admin],
  ] as const) {
    test(`${role}: ${capability} = ${expected}`, () =>
      expect(can(role, capability)).toBe(expected));
  }
}
