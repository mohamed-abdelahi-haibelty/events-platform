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

const organizerCapabilities: Capability[] = [
  "edit_organizer_events",
  "read_registrants",
  "export_registrants",
  "check_in",
  "manage_scan_agents",
  "request_options_support",
];
for (const capability of organizerCapabilities) {
  for (const role of ["visitor", "user", "admin"] as const) {
    for (const status of ["pending", "approved", "rejected", "suspended"] as const) {
      for (const isOwner of [true, false])
        test(`${role} ${capability} owner=${isOwner} status=${status}`, () =>
          expect(can(role, capability, { organizer: { isOwner, status } })).toBe(
            role !== "visitor" &&
              isOwner &&
              (status === "approved" || (capability === "check_in" && status === "suspended")),
          ));
    }
  }
}

for (const capability of organizerCapabilities) {
  test(`an active scan agent's event grant: ${capability}`, () => {
    const scope = { scanAgent: true };
    expect(can("user", capability, scope)).toBe(capability === "check_in");
    expect(can("visitor", capability, scope)).toBe(false);
  });
}
