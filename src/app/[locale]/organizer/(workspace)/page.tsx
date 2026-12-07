import { getLocale } from "next-intl/server";

import { getOrganizerForUser } from "@/features/organizers/queries";
import { redirect } from "@/lib/i18n/navigation";

/**
 * The organizer's home is their events: an approved organizer is sent to "Mes
 * événements" (approval emails and older links point here). Anyone else sees the
 * status of their application, rendered by the layout gate.
 */
export default async function OrganizerHomePage() {
  const organizer = await getOrganizerForUser();
  if (organizer?.status !== "approved") return null;
  redirect({ locale: await getLocale(), href: "/organizer/events" });
  return null;
}
