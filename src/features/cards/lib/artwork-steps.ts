/** The organizer's card stepper: 1 design → 2 check → 3 HEC → 4 approval → 5 live. */
export const ARTWORK_STEPS = ["design", "check", "hec", "approval", "live"] as const;
export type ArtworkStep = (typeof ARTWORK_STEPS)[number];

type SubmissionStatus = "submitted" | "in_progress" | "template_ready" | "withdrawn";
type ReviewStatus = "pending" | "changes_requested" | "approved";

export function artworkStep({
  submission,
  review,
  live,
}: {
  submission: SubmissionStatus | null;
  review: ReviewStatus | null;
  live: boolean;
}): ArtworkStep {
  if (submission === "submitted") return "check";
  if (submission === "in_progress") return "hec";
  if (review === "pending") return "approval";
  if (live) return "live";
  if (submission === "template_ready" && review === "changes_requested") return "approval";
  return "design";
}
