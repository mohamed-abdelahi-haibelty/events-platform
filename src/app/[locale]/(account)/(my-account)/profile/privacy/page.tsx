import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";

import { FormMessagesProvider } from "@/components/forms/form-messages-provider";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { buttonVariants } from "@/components/ui/button-variants";
import { DeleteAccountForm } from "@/features/privacy/components/delete-account-form";
import { DownloadDataForm } from "@/features/privacy/components/download-data-form";
import { RectificationForm } from "@/features/privacy/components/rectification-form";
import { dueAtFrom } from "@/features/privacy/lib/requests";
import {
  DATA_REQUEST_BADGE,
  getDataRequestLabels,
} from "@/features/privacy/components/privacy-labels";
import { getOwnPrivacyOverview } from "@/features/privacy/queries";
import { AccountNavigation } from "@/features/profile/components/account-navigation";
import { DATA_REQUEST_DUE_DAYS, type Locale } from "@/lib/config";
import { getAppFormatter } from "@/lib/i18n/format";
import { Link } from "@/lib/i18n/navigation";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("privacy");
  return { title: t("title") };
}

/** The person's rights over their data: download, correction, deletion, and their requests. */
export default async function PrivacyPage() {
  const overview = await getOwnPrivacyOverview();
  if (!overview) return null;
  const locale = (await getLocale()) as Locale;
  const t = await getTranslations("privacy");
  const labels = await getDataRequestLabels();
  const format = getAppFormatter({ locale });
  const date = (value: Date) => format.dateTime(value, "eventCardDate");
  // A request made now is due on this date (shown in the confirmations).
  const dueDate = date(dueAtFrom(new Date()));
  const days = String(DATA_REQUEST_DUE_DAYS);

  return (
    <>
      <PageHeader title={t("title")} titleClassName="lg:text-[32px]" />
      <AccountNavigation />
      {/* From `lg` the intro sits right under the title, as a subtitle. */}
      <p className="mt-4 max-w-3xl text-small text-muted-foreground lg:-mt-3 lg:max-w-none lg:text-body">
        {t("intro", { days })}
      </p>
      <FormMessagesProvider>
        {/* From `lg`: download and deletion first, then correction and the requests. */}
        <div className="mt-4 grid items-start gap-4 lg:mt-0 lg:grid-cols-2">
          <section
            aria-labelledby="privacy-download"
            className="flex min-w-0 flex-col gap-3 rounded-md bg-card p-4 lg:rounded-lg lg:p-6"
          >
            <h2 id="privacy-download" className="font-display text-h2 font-extrabold">
              {t("download.title")}
            </h2>
            <p className="text-small text-muted-foreground">{t("download.intro")}</p>
            <DownloadDataForm
              labels={{
                sendCode: t("download.sendCode"),
                codeSent: t("download.codeSent"),
                code: t("download.code"),
                confirm: t("download.confirm"),
                ready: t("download.ready"),
                json: t("download.json"),
                html: t("download.html"),
                again: t("download.again"),
              }}
            />
          </section>

          <section
            aria-labelledby="privacy-correct"
            className="flex min-w-0 flex-col gap-3 rounded-md bg-card p-4 lg:order-1 lg:rounded-lg lg:p-6"
          >
            <h2 id="privacy-correct" className="font-display text-h2 font-extrabold">
              {t("correct.title")}
            </h2>
            <p className="text-small text-muted-foreground">{t("correct.intro")}</p>
            <Link href="/profile" className={buttonVariants({ variant: "ghost" })}>
              {t("correct.profileLink")}
            </Link>
            <RectificationForm
              labels={{
                details: t("correct.details"),
                detailsHint: t("correct.detailsHint"),
                submit: t("correct.submit"),
                sent: t("correct.sent", { date: dueDate }),
              }}
            />
          </section>

          <section
            aria-labelledby="privacy-delete"
            className="flex min-w-0 flex-col gap-3 rounded-md bg-card p-4 lg:self-stretch lg:rounded-lg lg:bg-brand-peach lg:p-6"
            data-testid="privacy-delete"
          >
            <h2 id="privacy-delete" className="font-display text-h2 font-extrabold">
              {t("delete.title")}
            </h2>
            <p className="text-small">{t("delete.intro")}</p>
            <ul className="flex list-disc flex-col gap-1 ps-5 text-small text-muted-foreground lg:text-foreground">
              <li>{t("delete.signOut")}</li>
              <li>{t("delete.registrations")}</li>
              <li>{t("delete.statistics")}</li>
              <li>{t("delete.erasure", { days })}</li>
            </ul>
            {overview.organizerWithUpcomingEvents ? (
              <p className="rounded-md bg-brand-sky p-3 text-small">
                {t("delete.organizerNotice")}
              </p>
            ) : null}
            {overview.pendingDeletion ? (
              <p className="text-small font-semibold">{t("delete.pending")}</p>
            ) : (
              <DeleteAccountForm
                labels={{
                  sendCode: t("delete.sendCode"),
                  codeSent: t("delete.codeSent"),
                  code: t("delete.code"),
                  confirmLabel: t("delete.confirmLabel"),
                  submit: t("delete.submit"),
                  flagged: t("delete.flagged", { date: dueDate }),
                }}
              />
            )}
          </section>

          <section
            aria-labelledby="privacy-requests"
            className="flex min-w-0 flex-col gap-3 rounded-md bg-card p-4 lg:order-1 lg:rounded-lg lg:p-6"
          >
            <h2 id="privacy-requests" className="font-display text-h2 font-extrabold">
              {t("requests.title")}
            </h2>
            {overview.requests.length === 0 ? (
              <p className="text-small text-muted-foreground">{t("requests.empty")}</p>
            ) : (
              <ul className="flex flex-col gap-2" data-testid="own-data-requests">
                {overview.requests.map((request) => (
                  <li key={request.id} className="flex flex-col gap-1 rounded-md bg-muted p-3">
                    <span className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-small font-bold">{labels.kinds[request.kind]}</span>
                      <StatusBadge
                        status={DATA_REQUEST_BADGE[request.status]}
                        label={labels.statuses[request.status]}
                      />
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {t("requests.created", { date: date(request.createdAt) })}
                      {" · "}
                      {request.closedAt
                        ? t("requests.closed", { date: date(request.closedAt) })
                        : t("requests.due", { date: date(request.dueAt) })}
                    </span>
                    {request.resolutionNote ? (
                      <div className="flex flex-col gap-0.5">
                        <span className="text-xs font-semibold">{t("requests.note")}</span>
                        <p className="text-small whitespace-pre-line" dir="auto">
                          {request.resolutionNote}
                        </p>
                      </div>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </FormMessagesProvider>
    </>
  );
}
