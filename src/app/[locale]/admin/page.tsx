import { ChevronRightIcon } from "lucide-react";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { PageHeader } from "@/components/page-header";
import { Card } from "@/components/ui/card";
import { getAdminQueueCounts } from "@/features/admin/queries";
import type { AdminQueueKey } from "@/lib/admin/queues";
import { Link } from "@/lib/i18n/navigation";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("navigation");
  return { title: t("adminDashboard") };
}

export default async function AdminDashboardPage() {
  const [t, tNavigation, queues] = await Promise.all([
    getTranslations("admin"),
    getTranslations("navigation"),
    getAdminQueueCounts(),
  ]);
  const labels: Record<AdminQueueKey, string> = { organizers: t("queues.organizers") };
  const waiting = queues.reduce((total, queue) => total + queue.count, 0);

  return (
    <div className="flex flex-col gap-gutter lg:gap-4">
      <PageHeader title={tNavigation("adminDashboard")} />
      <section
        aria-label={t("overview.description")}
        className="grid gap-gutter lg:grid-cols-3 lg:gap-4"
      >
        {queues.map((queue) => (
          <Link
            key={queue.key}
            href={queue.path}
            className="rounded-lg focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            <Card tone={queue.count > 0 ? "lime" : "default"} className="gap-1 px-4 py-3.5">
              <span className="flex items-center justify-between gap-2 text-sm font-semibold">
                {labels[queue.key]}
                <ChevronRightIcon aria-hidden className="size-4.5 rtl:-scale-x-100" />
              </span>
              <span className="font-display text-stat tabular-nums">{queue.count}</span>
              <span className="text-xs font-semibold">
                {t("overview.waiting", { count: queue.count })}
              </span>
            </Card>
          </Link>
        ))}
      </section>
      {waiting === 0 ? (
        <p className="text-sm font-semibold text-muted-foreground">{t("overview.allClear")}</p>
      ) : null}
    </div>
  );
}
