import type { z } from "zod";
import type { eventStatusSchema } from "../schemas";

type EventStatus = z.infer<typeof eventStatusSchema>;
/** Moderation belongs to admins; organizers submit/resubmit and cancel their own events. */
export function canTransitionEvent(
  from: EventStatus,
  to: EventStatus,
  actor: "organizer" | "admin",
  seeded = false,
): boolean {
  if (actor === "organizer")
    return (
      !seeded &&
      (((from === "draft" || from === "rejected") && to === "submitted") ||
        (from === "published" && to === "cancelled"))
    );
  return (
    (from === "submitted" && (to === "published" || to === "rejected")) ||
    (from === "published" && (to === "cancelled" || to === "archived")) ||
    (seeded && from === "draft" && to === "published")
  );
}
