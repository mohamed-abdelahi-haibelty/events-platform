import { CheckIcon, ChevronDownIcon, PhoneIcon } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { z } from "zod";

import { FormMessagesProvider } from "@/components/forms/form-messages-provider";
import { PageHeader } from "@/components/page-header";
import { buttonVariants } from "@/components/ui/button-variants";
import { SupportCallForm } from "@/features/support/components/support-call-form";
import { getSupportLabels } from "@/features/support/components/support-labels";
import { SupportWithdrawButton } from "@/features/support/components/support-withdraw-button";
import { progressOf } from "@/features/support/lib/status";
import {
  getSupportRequestForm,
  listOwnSupportRequests,
  type OwnSupportRequest,
} from "@/features/support/queries";
import { AGENCY_NAME, type Locale } from "@/lib/config";
import { getAppFormatter } from "@/lib/i18n/format";
import { Link } from "@/lib/i18n/navigation";
import { encodeKeysetCursor, parseKeysetCursor } from "@/lib/keyset-cursor";
import { cn } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("support.page");
  return { title: t("title"), robots: { index: false } };
}

const querySchema = z.object({
  cursor: z.string().max(200).optional().catch(undefined),
  event: z.uuid().optional().catch(undefined),
});

/**
 * The organizer asks for a call in two taps (the need, then the number), and sees which
 * calls are still to come. What is needed is talked through on the phone, not written
 * here; `?event=` attaches the event the organizer came from.
 */
export default async function OrganizerSupportPage({
  searchParams,
}: PageProps<"/[locale]/organizer/support">) {
  const query = querySchema.parse(await searchParams);
  const cursor = parseKeysetCursor(query.cursor);
  const locale = (await getLocale()) as Locale;
  const [page, data] = await Promise.all([
    listOwnSupportRequests(cursor, locale),
    getSupportRequestForm(locale, query.event ?? null),
  ]);
  if (!page || !data) notFound();
  const t = await getTranslations("support.page");
  const { kinds } = await getSupportLabels();
  const open = page.rows.filter((request) => progressOf(request.status) !== "finished");
  const finished = page.rows.filter((request) => progressOf(request.status) === "finished");
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-4">
        <div className="flex max-w-3xl flex-col gap-1.5">
          <PageHeader title={t("title")} />
          <p className="text-sm text-pretty text-muted-foreground lg:text-body">
            {t("lead", { agency: AGENCY_NAME })}
          </p>
        </div>
        <section aria-labelledby="needs" className="flex flex-col gap-2.5">
          <h2 id="needs" className="font-display text-h2">
            {t("question")}
          </h2>
          {data.event ? (
            <p className="text-small font-semibold">
              {/* Isolated: the title may be in another script than the page. */}
              {t("forEvent", { event: `⁨${data.event.title}⁩` })}
            </p>
          ) : null}
          <FormMessagesProvider>
            <SupportCallForm
              organizerId={data.organizerId}
              eventId={data.event?.id ?? null}
              phone={data.phone}
              labels={{
                needs: {
                  communication: {
                    name: kinds.communication,
                    example: t("examples.communication"),
                  },
                  organization: { name: kinds.organization, example: t("examples.organization") },
                  sponsorship: { name: kinds.sponsorship, example: t("examples.sponsorship") },
                  other: { name: kinds.other, example: t("examples.other") },
                },
                dialogText: t("dialogText"),
                phone: t("phone"),
                detail: t("detail"),
                detailHint: t("detailHint"),
                submit: t("submit"),
                sending: t("sending"),
                done: t("done"),
                close: t("close"),
              }}
            />
          </FormMessagesProvider>
        </section>
      </div>

      {open.length > 0 ? (
        <section aria-labelledby="open-requests" className="flex flex-col gap-2.5">
          <h2 id="open-requests" className="font-display text-h2">
            {t("open")}
          </h2>
          <FormMessagesProvider>
            <RequestList requests={open} locale={locale} kinds={kinds} />
          </FormMessagesProvider>
        </section>
      ) : null}
      {finished.length > 0 ? (
        <details className="group">
          <summary className="flex min-h-12 w-fit cursor-pointer list-none items-center gap-2 rounded-sm text-sm font-bold focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none [&::-webkit-details-marker]:hidden">
            {t("finished", { count: finished.length })}
            <ChevronDownIcon
              aria-hidden
              className="size-5 transition-transform duration-180 ease-out-soft group-open:rotate-180 motion-reduce:transition-none"
            />
          </summary>
          <RequestList requests={finished} locale={locale} kinds={kinds} />
        </details>
      ) : null}
      {cursor || page.next ? (
        <div className="flex flex-wrap gap-2">
          {cursor ? (
            <Link href="/organizer/support" className={buttonVariants({ variant: "ghost" })}>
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
              {t("older")}
            </Link>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

async function RequestList({
  requests,
  locale,
  kinds,
}: {
  requests: readonly OwnSupportRequest[];
  locale: Locale;
  kinds: Awaited<ReturnType<typeof getSupportLabels>>["kinds"];
}) {
  const t = await getTranslations("support.page");
  const format = getAppFormatter({ locale });
  return (
    <ul className="divide-y divide-border rounded-lg bg-card px-4 lg:px-5">
      {requests.map((request) => {
        const progress = progressOf(request.status);
        const waiting = progress === "waiting";
        const Icon = progress === "finished" ? CheckIcon : PhoneIcon;
        return (
          <li
            key={request.id}
            data-testid="support-request"
            data-progress={progress}
            className="flex items-start gap-3 py-4"
          >
            <span
              aria-hidden
              className={cn(
                "flex size-10 shrink-0 items-center justify-center rounded-full",
                progress === "finished" ? "bg-muted text-muted-foreground" : "bg-brand-lime",
              )}
            >
              <Icon className="size-4.5" />
            </span>
            <div className="flex max-w-prose min-w-0 flex-1 flex-col gap-1">
              <h3 className="font-display font-extrabold">
                {kinds[request.kind]}
                {request.eventTitle ? (
                  <>
                    {" · "}
                    <bdi className="wrap-anywhere">{request.eventTitle}</bdi>
                  </>
                ) : null}
              </h3>
              <p className="text-small font-semibold">
                {waiting
                  ? request.contactMethod === "phone"
                    ? // Isolated: the number stays left to right inside Arabic text.
                      t("progress.callOn", { phone: `⁦${request.contactValue}⁩` })
                    : t("progress.waiting")
                  : progress === "inProgress"
                    ? t("progress.inProgress")
                    : t("progress.finished")}
              </p>
              <p className="text-xs text-muted-foreground">
                {t("sentOn", { date: format.dateTime(request.createdAt, "cardDate") })}
              </p>
              {request.message ? (
                <p className="text-small wrap-anywhere whitespace-pre-line" dir="auto">
                  {request.message}
                </p>
              ) : null}
              {request.publicNote ? (
                <div className="mt-1 flex flex-col gap-0.5 rounded-md bg-muted px-3 py-2.5">
                  <p className="text-xs text-muted-foreground">{t("note")}</p>
                  <p className="text-sm font-semibold wrap-anywhere whitespace-pre-line" dir="auto">
                    {request.publicNote}
                  </p>
                </div>
              ) : null}
              {waiting ? (
                <SupportWithdrawButton
                  requestId={request.id}
                  labels={{
                    cancel: t("cancel"),
                    cancelling: t("cancelling"),
                    name: t("cancelFor", { kind: kinds[request.kind] }),
                  }}
                />
              ) : null}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
