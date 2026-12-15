import { JsonLd } from "@/components/json-ld";
import { absoluteUrl } from "@/lib/seo/metadata";
import { buildOrganization, buildWebSite } from "@/lib/seo/structured-data";
import { APP_NAME } from "@/lib/config";
import { buildMetadata } from "@/lib/seo/metadata";
import { getLocale, getTranslations } from "next-intl/server";

import { buttonVariants } from "@/components/ui/button-variants";
import { Card } from "@/components/ui/card";
import { HomeEvents } from "@/features/events/components/home-events";
import { AGENCY_NAME } from "@/lib/config";
import { Link } from "@/lib/i18n/navigation";
import { cn } from "@/lib/utils";

export async function generateMetadata() {
  const t = await getTranslations("seo");
  return buildMetadata({
    title: t("homeTitle"),
    description: t("homeDescription"),
    path: "/",
    locale: await getLocale(),
  });
}

/** Allowed to block: the event data must be in the HTML (see the catalogue layout). */
export const instant = false;

/** Home: the event data renders per request from cached reads. */
export default async function HomePage() {
  const t = await getTranslations("home");
  return (
    <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-6 lg:gap-4">
      <JsonLd data={buildOrganization({ name: AGENCY_NAME, url: absoluteUrl("/") })} />
      <JsonLd data={buildWebSite({ name: APP_NAME, url: absoluteUrl("/") })} />
      <HomeEvents />
      {/* Phones and tablets; the desktop grid carries its own organizer tile. */}
      <Card tone="green" span="full" className="gap-2 p-5 lg:hidden">
        <h2 className="font-display text-h2">{t("organizersTitle")}</h2>
        <p className="text-small">{t("organizersBody")}</p>
        <Link
          href="/become-organizer"
          className={cn(
            buttonVariants({ size: "md" }),
            "mt-2 self-start bg-brand-lime text-foreground",
          )}
        >
          {t("organizersAction")}
        </Link>
      </Card>
      <Card
        tone="peach"
        span="full"
        className="gap-2 p-5 lg:flex-row lg:items-center lg:justify-between lg:gap-6 lg:p-7"
      >
        <div className="flex flex-col gap-2 lg:gap-1">
          <h2 className="font-display text-h2">{t("agencyTitle")}</h2>
          <p className="text-small">{t("agencyBody", { agency: AGENCY_NAME })}</p>
        </div>
        <Link
          href="/about"
          className={cn(buttonVariants({ size: "md" }), "mt-2 self-start lg:mt-0 lg:self-center")}
        >
          {t("agencyAction")}
        </Link>
      </Card>
    </div>
  );
}
