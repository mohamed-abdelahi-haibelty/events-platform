import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";

import { FormMessagesProvider } from "@/components/forms/form-messages-provider";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { DownloadDataForm } from "@/features/privacy/components/download-data-form";
import { DATA_REQUEST_BADGE } from "@/features/privacy/components/privacy-labels";
import { getOwnPrivacyOverview } from "@/features/privacy/queries";
import { AccountNavigation } from "@/features/profile/components/account-navigation";
import { DATA_REQUEST_DUE_DAYS, type Locale } from "@/lib/config";
import { getAppFormatter } from "@/lib/i18n/format";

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
  const format = getAppFormatter({ locale });
  const date = (value: Date) => format.dateTime(value, "eventCardDate");

  return (
    <>
      <PageHeader title={t("title")} />
      <AccountNavigation />
      <p className="mt-4 max-w-3xl text-small text-muted-foreground">
        {t("intro", { days: String(DATA_REQUEST_DUE_DAYS) })}
      </p>
      <FormMessagesProvider>
        <div className="mt-4 grid items-start gap-4 lg:grid-cols-2">
          <section
            aria-labelledby="privacy-download"
            className="flex min-w-0 flex-col gap-3 rounded-md bg-card p-4 lg:p-6"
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
            aria-labelledby="privacy-requests"
            className="flex min-w-0 flex-col gap-3 rounded-md bg-card p-4 lg:p-6"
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
                      <span className="text-small font-bold">{t(`kinds.${request.kind}`)}</span>
                      <StatusBadge
                        status={DATA_REQUEST_BADGE[request.status]}
                        label={t(`statuses.${request.status}`)}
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
