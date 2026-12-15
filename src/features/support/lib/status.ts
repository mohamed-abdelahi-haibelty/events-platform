/** What the organizer asks the agency for. */
export const SUPPORT_KINDS = ["communication", "organization", "sponsorship", "other"] as const;
export type SupportKind = (typeof SUPPORT_KINDS)[number];

/** The agency's pipeline, in board order. */
export const SUPPORT_STATUSES = [
  "new",
  "contacted",
  "proposal_sent",
  "won",
  "lost",
  "closed",
] as const;
export type SupportStatus = (typeof SUPPORT_STATUSES)[number];

export const OPEN_SUPPORT_STATUSES = ["new", "contacted", "proposal_sent"] as const;

/**
 * Where a request can go from each status. The pipeline only moves forward; an
 * outcome (won, lost) is filed by closing it, and a closed request stays closed.
 */
const NEXT: Record<SupportStatus, readonly SupportStatus[]> = {
  new: ["contacted", "proposal_sent", "won", "lost", "closed"],
  contacted: ["proposal_sent", "won", "lost", "closed"],
  proposal_sent: ["won", "lost", "closed"],
  won: ["closed"],
  lost: ["closed"],
  closed: [],
};

/** Where the organizer sees their request: the agency's pipeline words stay with the agency. */
export type SupportProgress = "waiting" | "inProgress" | "finished";

export function progressOf(status: SupportStatus): SupportProgress {
  switch (status) {
    case "new":
      return "waiting";
    case "contacted":
    case "proposal_sent":
    case "won":
      return "inProgress";
    case "lost":
    case "closed":
      return "finished";
    default: {
      const unknown: never = status;
      return unknown;
    }
  }
}

export function nextStatuses(from: SupportStatus): readonly SupportStatus[] {
  return NEXT[from];
}

export function canMoveTo(from: SupportStatus, to: SupportStatus): boolean {
  return NEXT[from].includes(to);
}

export function isOpenStatus(status: SupportStatus): boolean {
  return (OPEN_SUPPORT_STATUSES as readonly SupportStatus[]).includes(status);
}

/** An open request whose follow-up date (`yyyy-MM-dd`) is today or earlier. */
export function isFollowUpDue(
  request: { status: SupportStatus; followUpOn: string | null },
  today: string,
): boolean {
  return request.followUpOn !== null && isOpenStatus(request.status) && request.followUpOn <= today;
}
