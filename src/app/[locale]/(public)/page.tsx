import { getTranslations } from "next-intl/server";
import { Suspense } from "react";

import { HomeSkeleton } from "@/components/shell/skeletons";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { HomeEvents } from "@/features/events/components/home-events";
import { AGENCY_NAME } from "@/lib/config";
import { Link } from "@/lib/i18n/navigation";
import { cn } from "@/lib/utils";

/**
 * Home: the event data streams in per request from cached reads; the organizer and
 * agency tiles are part of the static shell.
 */
export default async function HomePage() {
  const t = await getTranslations("home");
  return (
    <div className="grid grid-cols-2 gap-2.5 lg:gap-4">
      <Suspense fallback={<HomeSkeleton />}>
        <HomeEvents />
      </Suspense>
      <Card tone="green" span="full" className="gap-2 p-5 lg:col-span-1 lg:p-6">
        <h2 className="font-display text-h2">{t("organizersTitle")}</h2>
        <p className="text-small">{t("organizersBody")}</p>
        <Link
          href="/organizer"
          className={cn(
            buttonVariants({ size: "md" }),
            "mt-2 self-start bg-brand-lime text-foreground",
          )}
        >
          {t("organizersAction")}
        </Link>
      </Card>
      <Card tone="peach" span="full" className="gap-2 p-5 lg:col-span-1 lg:p-6">
        <h2 className="font-display text-h2">{t("agencyTitle")}</h2>
        <p className="text-small">{t("agencyBody", { agency: AGENCY_NAME })}</p>
        <Link href="/about" className={cn(buttonVariants({ size: "md" }), "mt-2 self-start")}>
          {t("agencyAction")}
        </Link>
      </Card>
    </div>
  );
}
