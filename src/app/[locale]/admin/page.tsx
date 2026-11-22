import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { z } from "zod";

import { PageHeader } from "@/components/page-header";
import { DashboardView } from "@/features/admin/components/dashboard-view";
import { getAdminDashboard } from "@/features/admin/dashboard-queries";
import { DASHBOARD, type Locale } from "@/lib/config";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("navigation");
  return { title: t("adminDashboard") };
}

const paramsSchema = z.object({
  period: z.enum(DASHBOARD.periods).catch(DASHBOARD.defaultPeriod).default(DASHBOARD.defaultPeriod),
});

/** The platform at a glance: aggregates (cached five minutes), queues and operations. */
export default async function AdminDashboardPage({ searchParams }: PageProps<"/[locale]/admin">) {
  const { period } = paramsSchema.parse(await searchParams);
  const locale = (await getLocale()) as Locale;
  const { stats, queues } = await getAdminDashboard(period, locale);
  const tNavigation = await getTranslations("navigation");
  const t = await getTranslations("admin.dashboard");
  return (
    <div className="flex flex-col gap-gutter lg:gap-4">
      <div className="flex flex-col gap-1">
        <PageHeader title={tNavigation("adminDashboard")} />
        <p className="text-sm text-muted-foreground">{t("intro")}</p>
      </div>
      <DashboardView stats={stats} queues={queues} locale={locale} />
    </div>
  );
}
