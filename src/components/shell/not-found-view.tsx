import { getTranslations } from "next-intl/server";

import { STATUS_TILE_ACTION_CLASSES, StatusTile } from "@/components/status-tile";
import { Link } from "@/lib/i18n/navigation";

/** The translated 404: what happened, and the way back to the calendar. */
export async function NotFoundView() {
  const t = await getTranslations("notFound");

  return (
    <StatusTile
      title={t("title")}
      message={t("message")}
      action={
        <Link href="/events" className={STATUS_TILE_ACTION_CLASSES}>
          {t("action")}
        </Link>
      }
    />
  );
}
