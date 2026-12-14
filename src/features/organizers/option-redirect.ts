import "server-only";
import { getLocale } from "next-intl/server";
import { notFound } from "next/navigation";

import { requireEventAccess } from "@/lib/authz";
import { redirect } from "@/lib/i18n/navigation";

/**
 * A page of a paid option (scan agents, custom card) on an event without that option:
 * its owner is sent to the event's paid options, where the option is offered with a
 * line saying why they landed there; anyone else gets a not found.
 */
export async function redirectToOptions(
  eventId: string,
  from: "scan-agents" | "card-template",
): Promise<never> {
  const access = await requireEventAccess(eventId, "manage");
  if (!access.ok || !access.value.organizerId) notFound();
  redirect({
    locale: await getLocale(),
    // `from` says on arrival why the page led here, and that one tap asks for it.
    href: { pathname: "/organizer/events/[id]/options", params: { id: eventId }, query: { from } },
  });
  // `redirect` throws; this keeps the type checker certain.
  notFound();
}
