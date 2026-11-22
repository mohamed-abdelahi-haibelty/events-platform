export type PlatformRole = "visitor" | "user" | "admin";
export type Capability =
  | "browse_events"
  | "send_sponsor_inquiry"
  | "manage_own_registrations"
  | "edit_seeded_events"
  | "edit_organizer_events"
  | "read_registrants"
  | "export_registrants"
  | "check_in"
  | "manage_scan_agents"
  | "request_options_support"
  | "verify_moderate_activate"
  | "manage_taxonomy_accounts_requests"
  | "read_audit_dashboard";

export type PermissionScope = {
  scanAgent?: boolean;
  organizer?: { isOwner: boolean; status: "pending" | "approved" | "rejected" | "suspended" };
};
/** An object scope must be derived from the database, never from client input. */
export function can(
  role: PlatformRole,
  capability: Capability,
  scope: PermissionScope = {},
): boolean {
  switch (capability) {
    case "browse_events":
    case "send_sponsor_inquiry":
      return true;
    case "manage_own_registrations":
      return role !== "visitor";
    case "edit_seeded_events":
    case "verify_moderate_activate":
    case "manage_taxonomy_accounts_requests":
    case "read_audit_dashboard":
      return role === "admin";
    case "check_in":
      if (role !== "visitor" && scope.scanAgent) return true;
      return (
        role !== "visitor" &&
        scope.organizer?.isOwner === true &&
        (scope.organizer.status === "approved" || scope.organizer.status === "suspended")
      );
    case "edit_organizer_events":
    case "read_registrants":
    case "export_registrants":
    case "manage_scan_agents":
    case "request_options_support":
      return (
        role !== "visitor" &&
        scope.organizer?.isOwner === true &&
        scope.organizer.status === "approved"
      );
  }
}
