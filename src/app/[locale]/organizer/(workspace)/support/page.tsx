import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { z } from "zod";

import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { buttonVariants } from "@/components/ui/button-variants";
import { Card } from "@/components/ui/card";
import { SupportCallToAction } from "@/features/support/components/support-cta";
import { getSupportLabels, SUPPORT_BADGE } from "@/features/support/components/support-labels";
import { listOwnSupportRequests } from "@/features/support/queries";
import type { Locale } from "@/lib/config";
import { getAppFormatter } from "@/lib/i18n/format";
import { Link } from "@/lib/i18n/navigation";
import { encodeKeysetCursor, parseKeysetCursor } from "@/lib/keyset-cursor";
import { cn } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("support.list");
  return { title: t("title"), robots: { index: false } };
}

const querySchema = z.object({ cursor: z.string().max(200).optional().catch(undefined) });

/** The organizer's requests to the agency: status and the agency's public reply. */
export default async function OrganizerSupportPage({
  searchParams,
}: PageProps<"/[locale]/organizer/support">) {
  const query = querySchema.parse(await searchParams);
  const cursor = parseKeysetCursor(query.cursor);
  const locale = (await getLocale()) as Locale;
  const page = await listOwnSupportRequests(cursor, locale);
  if (!page) notFound();
  const t = await getTranslations("support.list");
  const labels = await getSupportLabels();
  const format = getAppFormatter({ locale });
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <PageHeader title={t("title")} />
        <p className="text-small text-muted-foreground">{t("intro")}</p>
      </div>
      <SupportCallToAction />
      <section aria-labelledby="own-requests" className="flex flex-col gap-2.5">
        <h2 id="own-requests" className="font-display text-h2">
          {t("heading")}
        </h2>
        {page.rows.length === 0 ? (
          <EmptyState message={t("empty")} />
        ) : (
          <ul className="flex flex-col gap-2.5">
            {page.rows.map((request) => (
              <li key={request.id}>
                <Card className="gap-2 p-4" data-testid="support-request">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <h3 className="font-bold">{labels.kinds[request.kind]}</h3>
                      <p className="text-xs text-muted-foreground">
                        {t("sentOn", { date: format.dateTime(request.createdAt, "cardDate") })}
                        {request.eventTitle ? (
                          <>
                            {" · "}
                            <bdi className="wrap-anywhere">{request.eventTitle}</bdi>
                          </>
                        ) : null}
                      </p>
                    </div>
                    <StatusBadge
                      status={SUPPORT_BADGE[request.status]}
                      label={labels.statuses[request.status]}
                    />
                  </div>
                  <p className="line-clamp-3 text-small whitespace-pre-line" dir="auto">
                    {request.message}
                  </p>
                  {request.publicNote ? (
                    <section className="flex flex-col gap-1 rounded-md bg-muted px-3 py-2.5">
                      <h4 className="text-xs text-muted-foreground">
                        {t("reply")}
                        {request.publicNoteAt
                          ? ` ${t("replyOn", { date: format.dateTime(request.publicNoteAt, "cardDate") })}`
                          : null}
                      </h4>
                      <p className="text-sm font-semibold whitespace-pre-line" dir="auto">
                        {request.publicNote}
                      </p>
                    </section>
                  ) : request.status === "new" ? (
                    <p className="text-xs text-muted-foreground">{t("noReply")}</p>
                  ) : null}
                </Card>
              </li>
            ))}
          </ul>
        )}
        <div className="flex flex-wrap justify-center gap-2">
          {cursor ? (
            <Link href="/organizer/support" className={cn(buttonVariants({ variant: "ghost" }))}>
              {t("first")}
            </Link>
          ) : null}
          {page.next ? (
            <Link
              href={{
                pathname: "/organizer/support",
                query: { cursor: encodeKeysetCursor(page.next) },
              }}
              className={buttonVariants({ variant: "secondary" })}
            >
              {t("next")}
            </Link>
          ) : null}
        </div>
      </section>
    </div>
  );
}
