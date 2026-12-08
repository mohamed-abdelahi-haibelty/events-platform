import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { ArrowLeftIcon, ChevronRightIcon } from "lucide-react";
import { z } from "zod";

import { EmptyState } from "@/components/empty-state";
import { buttonVariants } from "@/components/ui/button-variants";
import { StatusBadge } from "@/features/sponsors/components/status-badge";
import { listEventInquiries } from "@/features/sponsors/queries";
import type { Locale } from "@/lib/config";
import { getAppFormatter } from "@/lib/i18n/format";
import { Link } from "@/lib/i18n/navigation";
import { cn } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("sponsors.inbox");
  return { title: t("metaTitle"), robots: { index: false } };
}

const querySchema = z.object({ after: z.string().max(80).optional() });

/** An event's sponsor inquiries for its organizer, newest first. */
export default async function SponsorInboxPage({
  params,
  searchParams,
}: PageProps<"/[locale]/organizer/events/[id]/sponsors">) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const query = querySchema.safeParse(await searchParams);
  const locale = (await getLocale()) as Locale;
  const inbox = await listEventInquiries(id, locale, query.success ? query.data.after : undefined);
  if (!inbox) notFound();
  const t = await getTranslations("sponsors.inbox");
  const format = getAppFormatter({ locale });
  const statusLabels = {
    new: t("status.new"),
    read: t("status.read"),
    replied: t("status.replied"),
    archived: t("status.archived"),
  };
  return (
    <div className="flex flex-col gap-4">
      <Link
        href={{ pathname: "/organizer/events/[id]/overview", params: { id } }}
        className={cn(buttonVariants({ variant: "icon" }), "bg-card lg:hidden")}
        aria-label={t("back")}
      >
        <ArrowLeftIcon aria-hidden className="rtl:-scale-x-100" />
      </Link>
      <div className="flex min-w-0 flex-col gap-1">
        <h1 className="font-display text-h1">{t("title")}</h1>
        <p className="text-small wrap-break-word text-muted-foreground">
          <bdi>{inbox.event.title}</bdi>
        </p>
      </div>
      {!inbox.event.seekingSponsors ? (
        <p className="rounded-md bg-warning px-4 py-3 text-small text-warning-foreground">
          {t("notSeeking")}
        </p>
      ) : null}
      <p className="text-small text-muted-foreground">{t("privacy")}</p>
      {inbox.items.length === 0 ? (
        <EmptyState message={t("empty")} />
      ) : (
        <ul className="flex flex-col gap-2">
          {inbox.items.map((item) => (
            <li key={item.id}>
              <Link
                href={{
                  pathname: "/organizer/events/[id]/sponsors/[inquiryId]",
                  params: { id, inquiryId: item.id },
                }}
                className="flex min-h-16 items-center gap-3 rounded-lg bg-card p-4 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              >
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span
                    className={cn(
                      "wrap-break-word",
                      item.status === "new" ? "font-extrabold" : "font-semibold",
                    )}
                  >
                    <bdi>{item.company}</bdi> · <bdi>{item.name}</bdi>
                  </span>
                  <span className="text-small text-muted-foreground">
                    {t("receivedOn", { date: format.dateTime(item.createdAt, "cardDate") })}
                  </span>
                </span>
                <StatusBadge status={item.status} label={statusLabels[item.status]} />
                <ChevronRightIcon aria-hidden className="size-5 shrink-0 rtl:-scale-x-100" />
              </Link>
            </li>
          ))}
        </ul>
      )}
      {inbox.nextCursor ? (
        <Link
          href={{
            pathname: "/organizer/events/[id]/sponsors",
            params: { id },
            query: { after: inbox.nextCursor },
          }}
          className={cn(buttonVariants({ variant: "secondary" }), "self-center")}
        >
          {t("loadMore")}
        </Link>
      ) : null}
    </div>
  );
}
