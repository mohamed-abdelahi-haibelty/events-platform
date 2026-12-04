import { ArrowLeftIcon } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { z } from "zod";

import { FormMessagesProvider } from "@/components/forms/form-messages-provider";
import { Logo } from "@/components/logo";
import { StatusBadge } from "@/components/status-badge";
import { Card } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button-variants";
import { SupportRequestForm } from "@/features/support/components/support-request-form";
import { getSupportLabels, SUPPORT_BADGE } from "@/features/support/components/support-labels";
import { SUPPORT_KINDS } from "@/features/support/lib/status";
import { getSupportRequestForm, listOwnSupportRequests } from "@/features/support/queries";
import { AGENCY_NAME, SUPPORT, type Locale } from "@/lib/config";
import { Link } from "@/lib/i18n/navigation";
import { cn } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("support.form");
  return { title: t("title"), robots: { index: false } };
}

const querySchema = z.object({
  kind: z.enum(SUPPORT_KINDS).optional().catch(undefined),
  event: z.uuid().optional().catch(undefined),
});

/** The request form; `?event=` preselects one of the organizer's events. */
export default async function NewSupportRequestPage({
  searchParams,
}: PageProps<"/[locale]/organizer/support/new">) {
  const query = querySchema.parse(await searchParams);
  const locale = (await getLocale()) as Locale;
  const [data, own] = await Promise.all([
    getSupportRequestForm(locale),
    listOwnSupportRequests(null, locale),
  ]);
  if (!data) notFound();
  const [t, tl, tc] = await Promise.all([
    getTranslations("support.form"),
    getTranslations("support.list"),
    getTranslations("support.cta"),
  ]);
  const { kinds, statuses } = await getSupportLabels();
  const recent = own?.rows.slice(0, SUPPORT.recentOnForm) ?? [];
  const eventId = data.events.some((event) => event.id === query.event) ? query.event : null;
  return (
    <div className="flex flex-col gap-4">
      <Link
        href="/organizer/support"
        className={cn(buttonVariants({ variant: "icon" }), "bg-card lg:hidden")}
        aria-label={t("back")}
      >
        <ArrowLeftIcon aria-hidden className="rtl:-scale-x-100" />
      </Link>
      <div className="flex flex-col gap-1">
        <h1 className="font-display text-h1">{t("title")}</h1>
        <p className="text-small text-muted-foreground lg:text-sm lg:font-medium">{t("intro")}</p>
      </div>
      <div className="flex flex-col gap-4 lg:grid lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:items-start lg:gap-3">
        <Card className="p-4 lg:p-6">
          <FormMessagesProvider>
            <SupportRequestForm
              organizerId={data.organizerId}
              contacts={{ email: data.email, phone: data.phone }}
              events={data.events}
              defaults={{ kind: query.kind ?? null, eventId: eventId ?? null }}
              labels={{
                kind: t("kind"),
                kinds,
                event: t("event"),
                noEvent: t("noEvent"),
                message: t("message"),
                messageHint: t("messageHint"),
                contactMethod: t("contactMethod"),
                byEmail: t("byEmail"),
                byPhone: t("byPhone"),
                contactEmail: t("contactEmail"),
                contactPhone: t("contactPhone"),
                preferredTime: t("preferredTime"),
                preferredTimeHint: t("preferredTimeHint"),
                submit: t("submit"),
                sending: t("sending"),
                successTitle: t("successTitle"),
                successBody: t("successBody"),
                toList: t("toList"),
              }}
            />
          </FormMessagesProvider>
        </Card>
        {/* Desktop only (mockup): who answers, and the latest requests. */}
        <div className="hidden flex-col gap-3 lg:flex">
          <section
            aria-label={tc("title")}
            className="flex items-center gap-4 rounded-lg bg-primary px-6 py-5 text-primary-foreground"
          >
            <Logo size={40} className="shrink-0" />
            <p className="text-sm">{tc("body", { agency: AGENCY_NAME })}</p>
          </section>
          <section aria-labelledby="recent-requests" className="rounded-lg bg-card px-4.5 py-5">
            <div className="flex items-center justify-between gap-3">
              <h2 id="recent-requests" className="font-display text-h2 lg:text-[18px]">
                {tl("heading")}
              </h2>
              <Link
                href="/organizer/support"
                className="inline-flex min-h-11 items-center rounded-sm text-small font-bold underline underline-offset-4 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              >
                {tl("all")}
              </Link>
            </div>
            {recent.length === 0 ? (
              <p className="text-small text-muted-foreground">{tl("empty")}</p>
            ) : (
              <table className="w-full border-collapse text-sm">
                <thead>
                  <tr className="border-b text-xs font-bold text-muted-foreground">
                    <th scope="col" className="px-3 py-2.5 text-start">
                      {tl("columns.kind")}
                    </th>
                    <th scope="col" className="px-3 py-2.5 text-start">
                      {tl("columns.event")}
                    </th>
                    <th scope="col" className="px-3 py-2.5 text-start">
                      {tl("columns.status")}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {recent.map((request) => (
                    <tr key={request.id} className="border-b border-muted">
                      <td className="px-3 py-3">
                        <span className="inline-flex rounded-full bg-brand-sky px-2.5 py-0.5 text-xs font-bold">
                          {kinds[request.kind]}
                        </span>
                      </td>
                      <td className="px-3 py-3">
                        {request.eventTitle ? (
                          <bdi className="wrap-anywhere">{request.eventTitle}</bdi>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="px-3 py-3">
                        <StatusBadge
                          status={SUPPORT_BADGE[request.status]}
                          label={statuses[request.status]}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
