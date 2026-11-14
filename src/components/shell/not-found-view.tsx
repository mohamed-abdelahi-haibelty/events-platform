import { getTranslations } from "next-intl/server";
import { CalendarIcon } from "lucide-react";

import { STATUS_TILE_ACTION_CLASSES, StatusTile } from "@/components/status-tile";
import { Link } from "@/lib/i18n/navigation";

/** The translated 404: what happened, and the way back to the calendar. */
export async function NotFoundView() {
  const t = await getTranslations("notFound");

  return (
    <StatusTile
      code="404"
      title={t("title")}
      message={t("message")}
      action={
        <Link href="/events" className={STATUS_TILE_ACTION_CLASSES}>
          <CalendarIcon aria-hidden className="size-5" />
          {t("action")}
        </Link>
      }
    />
  );
}
