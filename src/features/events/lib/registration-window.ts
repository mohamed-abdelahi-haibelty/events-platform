import type { EventValidation, eventStatusSchema } from "../schemas";
import type { z } from "zod";
type RegistrationEvent = Pick<
  EventValidation,
  | "startsAt"
  | "endsAt"
  | "registrationOpensAt"
  | "registrationClosesAt"
  | "capacity"
  | "registeredCount"
  | "ctaMode"
> & { status: z.infer<typeof eventStatusSchema> };
export type RegistrationState =
  "not_open" | "open" | "closed" | "full" | "cancelled" | "external" | "none";

/** Inclusive opening/closing instants match the registration transaction's BETWEEN. */
export function getRegistrationState(event: RegistrationEvent, now: Date): RegistrationState {
  if (event.status === "cancelled") return "cancelled";
  if (event.status !== "published") return "none";
  if (event.ctaMode === "external_link") return "external";
  if (event.ctaMode !== "register") return "none";
  if (now > event.endsAt || now > (event.registrationClosesAt ?? event.startsAt)) return "closed";
  if (event.registrationOpensAt && now < event.registrationOpensAt) return "not_open";
  if (event.capacity !== null && event.registeredCount >= event.capacity) return "full";
  return "open";
}
