import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { ArrowLeftIcon, MailIcon } from "lucide-react";
import { z } from "zod";

import { FormMessagesProvider } from "@/components/forms/form-messages-provider";
import { buttonVariants } from "@/components/ui/button-variants";
import { Card } from "@/components/ui/card";
import { StatusBadge } from "@/features/sponsors/components/status-badge";
import { StatusButtons } from "@/features/sponsors/components/status-buttons";
import { getEventInquiry } from "@/features/sponsors/queries";
import type { Locale } from "@/lib/config";
import { getAppFormatter } from "@/lib/i18n/format";
import { Link } from "@/lib/i18n/navigation";
import { cn } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("sponsors.inbox.detail");
  return { title: t("metaTitle"), robots: { index: false } };
}

/**
 * One sponsor inquiry: what the sponsor typed, shown as plain text (links are not
 * clickable), a "Reply by email" link with the subject filled in, and status changes.
 */
export default async function SponsorInquiryDetailPage({
  params,
}: PageProps<"/[locale]/organizer/events/[id]/sponsors/[inquiryId]">) {
  const { id, inquiryId } = await params;
  if (!z.uuid().safeParse(id).success || !z.uuid().safeParse(inquiryId).success) notFound();
  const locale = (await getLocale()) as Locale;
  const found = await getEventInquiry(id, inquiryId, locale);
  if (!found) notFound();
  const { event, inquiry } = found;
  const t = await getTranslations("sponsors.inbox");
  const format = getAppFormatter({ locale });
  const statusLabels = {
    new: t("status.new"),
    read: t("status.read"),
    replied: t("status.replied"),
    archived: t("status.archived"),
  };
  const mailto = `mailto:${encodeURIComponent(inquiry.email)}?subject=${encodeURIComponent(
    t("detail.replySubject", { title: event.title }),
  )}`;
  return (
    <div className="flex flex-col gap-4">
      <Link
        href={{ pathname: "/organizer/events/[id]/sponsors", params: { id } }}
        className={cn(buttonVariants({ variant: "icon" }), "bg-card")}
        aria-label={t("detail.back")}
      >
        <ArrowLeftIcon aria-hidden className="rtl:-scale-x-100" />
      </Link>
      <div className="flex flex-col gap-2 md:flex-row md:items-end md:justify-between">
        <div className="flex min-w-0 flex-col gap-1">
          <h1 className="font-display text-h1 wrap-break-word">
            <bdi>{inquiry.company}</bdi>
          </h1>
          <p className="text-small text-muted-foreground">
            <bdi>{inquiry.name}</bdi> ·{" "}
            {t("receivedOn", { date: format.dateTime(inquiry.createdAt, "cardDate") })}
          </p>
        </div>
        <StatusBadge status={inquiry.status} label={statusLabels[inquiry.status]} />
      </div>
      <Card className="gap-3">
        <dl className="grid gap-3 sm:grid-cols-2">
          <div className="min-w-0">
            <dt className="text-xs font-semibold text-muted-foreground">{t("detail.email")}</dt>
            <dd dir="ltr" className="text-start wrap-break-word">
              {inquiry.email}
            </dd>
          </div>
          {inquiry.phone ? (
            <div className="min-w-0">
              <dt className="text-xs font-semibold text-muted-foreground">{t("detail.phone")}</dt>
              <dd dir="ltr" className="text-start">
                {inquiry.phone}
              </dd>
            </div>
          ) : null}
        </dl>
        <div className="flex flex-col gap-1">
          <h2 className="text-xs font-semibold text-muted-foreground">{t("detail.message")}</h2>
          <p data-testid="inquiry-message" className="wrap-break-word whitespace-pre-line">
            {inquiry.message}
          </p>
        </div>
        <a href={mailto} className={cn(buttonVariants({ size: "md" }), "self-start")}>
          <MailIcon aria-hidden />
          {t("detail.reply")}
        </a>
      </Card>
      <section aria-labelledby="inquiry-status" className="flex flex-col gap-2">
        <h2 id="inquiry-status" className="font-display text-h3">
          {t("detail.markAs")}
        </h2>
        <FormMessagesProvider>
          <StatusButtons inquiryId={inquiry.id} current={inquiry.status} labels={statusLabels} />
        </FormMessagesProvider>
      </section>
      <p className="text-small text-muted-foreground">{t("privacy")}</p>
    </div>
  );
}
