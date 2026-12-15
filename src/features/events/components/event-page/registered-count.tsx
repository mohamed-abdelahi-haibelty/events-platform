import { UsersIcon } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { reportError } from "@/lib/errors/report";

import { getRegisteredCount } from "../../queries";

/** Below this, a number of registrations says "nobody goes" rather than "join them". */
const SHOWN_FROM = 5;

/**
 * "N registered", shown when the organizer allows it and there are a few. Its own short-lived cache entry,
 * rendered inside its own Suspense boundary; if the read fails the widget disappears
 * (and is reported), the page does not.
 */
export async function RegisteredCount({ eventId }: { eventId: string }) {
  let count: number | null;
  try {
    count = await getRegisteredCount(eventId);
  } catch (error) {
    reportError(error, { boundary: "segment" });
    return null;
  }
  if (count === null || count < SHOWN_FROM) return null;
  const t = await getTranslations("eventPage");
  return (
    <p className="flex items-center gap-2 text-small font-semibold">
      <UsersIcon aria-hidden className="size-4" />
      {t("registered", { count })}
    </p>
  );
}
