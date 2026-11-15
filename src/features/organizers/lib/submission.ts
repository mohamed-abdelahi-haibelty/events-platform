import { fail, ok } from "@/lib/errors/result";
import { canTransitionOrganizer, type OrganizerStatus } from "./status";

/**
 * One organizer per user in this version: a first application creates it; afterwards
 * only a rejected application may be edited and sent again (rejected → pending).
 */
export function submissionKind(current: OrganizerStatus | null) {
  if (current === null) return ok("create" as const);
  return canTransitionOrganizer(current, "pending", "organizer")
    ? ok("resubmit" as const)
    : fail("ORGANIZER_EXISTS");
}
