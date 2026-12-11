/** The organizer's event list tabs ("Mes événements"). */
export const OWN_EVENT_VIEWS = ["upcoming", "drafts", "past"] as const;
export type OwnEventView = (typeof OWN_EVENT_VIEWS)[number];

type Status = "draft" | "submitted" | "rejected" | "published" | "cancelled" | "archived";

/** Statuses of events not yet public: whatever their date, they are drafts to finish. */
export const DRAFT_STATUSES = ["draft", "submitted", "rejected"] as const;

/**
 * The tab an event is listed under: drafts until it is published; then upcoming until
 * it ends (cancelled ones included, so the organizer sees them), then past. Archived
 * events are past. The list query applies the same rule in SQL.
 */
export function ownEventView(status: Status, endsAt: Date, now: Date): OwnEventView {
  if ((DRAFT_STATUSES as readonly string[]).includes(status)) return "drafts";
  if (status === "archived") return "past";
  return endsAt < now ? "past" : "upcoming";
}

/** The tab the list opens on: the first one that has events, upcoming when none has. */
export function defaultOwnEventView(counts: Record<OwnEventView, number>): OwnEventView {
  return OWN_EVENT_VIEWS.find((view) => counts[view] > 0) ?? "upcoming";
}

/**
 * The tab a list request shows: the chosen one; every tab (null) while searching without
 * one, so a title is found whichever tab its event is in; else the default tab.
 */
export function ownEventListView(
  { view, q }: { view: OwnEventView | null; q: string | null },
  counts: Record<OwnEventView, number>,
): OwnEventView | null {
  if (view) return view;
  return q ? null : defaultOwnEventView(counts);
}
