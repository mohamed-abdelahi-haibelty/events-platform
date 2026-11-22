import { CalendarDaysIcon, ExternalLinkIcon, SettingsIcon } from "lucide-react";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { PageHeader } from "@/components/page-header";
import { getOrganizerForUser } from "@/features/organizers/queries";
import { SupportCallToAction } from "@/features/support/components/support-cta";
import { Link } from "@/lib/i18n/navigation";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("navigation");
  return { title: t("dashboard") };
}

/** Approved organizers only (the layout gate shows the status to anyone else). */
export default async function OrganizerDashboardPage() {
  const organizer = await getOrganizerForUser();
  if (organizer?.status !== "approved") return null;
  const t = await getTranslations("navigation");
  const tDashboard = await getTranslations("organizerDashboard");
  const tile =
    "flex min-h-24 flex-col justify-between gap-3 rounded-lg bg-card p-4 text-small font-bold focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none";
  return (
    <>
      <PageHeader title={t("dashboard")} />
      <p className="mt-1 text-small text-muted-foreground">
        {tDashboard("welcome", { name: organizer.name })}
      </p>
      <div className="mt-4 grid grid-cols-2 gap-2.5 lg:max-w-2xl lg:gap-4">
        <Link href="/organizer/events" className={tile}>
          <CalendarDaysIcon aria-hidden className="size-5.5" />
          {t("myEvents")}
        </Link>
        <Link href="/organizer/settings" className={tile}>
          <SettingsIcon aria-hidden className="size-5.5" />
          {tDashboard("settings")}
        </Link>
        <Link
          href={{ pathname: "/organizers/[slug]", params: { slug: organizer.slug } }}
          className={tile}
        >
          <ExternalLinkIcon aria-hidden className="size-5.5 rtl:-scale-x-100" />
          {tDashboard("publicPage")}
        </Link>
      </div>
      <div className="mt-4 lg:max-w-2xl">
        <SupportCallToAction />
      </div>
    </>
  );
}
