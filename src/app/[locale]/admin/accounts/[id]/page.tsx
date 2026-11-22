import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import type { DecisionChoice } from "@/components/admin/decision-panel";
import { FormMessagesProvider } from "@/components/forms/form-messages-provider";
import { Timeline } from "@/components/admin/timeline";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { Card } from "@/components/ui/card";
import { getAccountForAdmin } from "@/features/admin/account-queries";
import { AccountDecisionForm } from "@/features/admin/components/account-decision-form";
import { OrganizerDecisionForm } from "@/features/organizers/components/organizer-decision-form";
import { listAuditTimeline } from "@/features/admin/queries";
import { getReviewLabels } from "@/features/organizers/components/review-labels";
import { ADMIN } from "@/lib/config";
import { getAppFormatter } from "@/lib/i18n/format";
import { Link } from "@/lib/i18n/navigation";

export async function generateMetadata() {
  const t = await getTranslations("adminAccounts");
  return { title: t("detail") };
}

export default async function AccountPage({ params }: PageProps<"/[locale]/admin/accounts/[id]">) {
  const { id } = await params;
  const [account, locale] = await Promise.all([getAccountForAdmin(id), getLocale()]);
  if (!account) notFound();
  const t = await getTranslations("adminAccounts");
  const { statuses: organizerLabels } = await getReviewLabels();
  const format = getAppFormatter({ locale });
  const audit = await Promise.all([
    listAuditTimeline("user", account.id),
    account.organizer ? listAuditTimeline("organizer", account.organizer.id) : [],
  ]);
  const entries = audit
    .flat()
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime() || b.id.localeCompare(a.id))
    .slice(0, ADMIN.timelineLimit);
  const actions: Record<string, string> = {
    "account.suspended": t("auditSuspended"),
    "account.reactivated": t("auditReactivated"),
    "account.admin_promoted": t("auditGranted"),
    "account.admin_revoked": t("auditRevoked"),
    "organizer.suspended": t("auditOrganizerSuspended"),
    "organizer.reinstated": t("auditOrganizerReinstated"),
  };
  const choices: DecisionChoice[] = [
    account.suspended
      ? { value: "reactivate", label: t("reactivate"), tone: "approve" }
      : { value: "suspend", label: t("suspend"), tone: "reject" },
  ];
  if (account.role !== "admin")
    choices.push({ value: "grant_admin", label: t("grant"), tone: "approve" });
  if (account.role === "admin" && !account.isViewer)
    choices.push({ value: "revoke_admin", label: t("revoke"), tone: "reject" });
  const organizerChoice: DecisionChoice | null =
    account.organizer?.status === "approved"
      ? { value: "suspend", label: t("suspendOrganizer"), tone: "reject" }
      : account.organizer?.status === "suspended"
        ? { value: "reinstate", label: t("reinstateOrganizer"), tone: "approve" }
        : null;
  const labels = {
    reason: t("reason"),
    reasonPlaceholder: t("reasonPlaceholder"),
    pending: t("pending"),
    done: t("saved"),
  };
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <Link
        href="/admin/accounts"
        className="inline-flex min-h-11 items-center justify-self-start underline"
      >
        {t("title")}
      </Link>
      <div className="wrap-anywhere" dir="auto">
        <PageHeader title={account.name} />
      </div>
      <Card className="gap-3 p-3 sm:p-4">
        <h2 className="font-bold">{t("profile")}</h2>
        <dl className="grid gap-3 sm:grid-cols-2">
          <div>
            <dt className="text-sm text-muted-foreground">{t("email")}</dt>
            <dd className="wrap-anywhere">
              <bdi>{account.email}</bdi>
            </dd>
          </div>
          <div>
            <dt className="text-sm text-muted-foreground">{t("phone")}</dt>
            <dd>
              <bdi>{account.phone ?? "—"}</bdi>
            </dd>
          </div>
          <div>
            <dt className="text-sm text-muted-foreground">{t("role")}</dt>
            <dd>{account.role === "admin" ? t("admin") : t("participant")}</dd>
          </div>
          <div>
            <dt className="text-sm text-muted-foreground">{t("status")}</dt>
            <dd>
              <StatusBadge
                status={account.suspended ? "suspended" : "approved"}
                label={account.suspended ? t("suspended") : t("active")}
              />
            </dd>
          </div>
          <div>
            <dt className="text-sm text-muted-foreground">{t("created")}</dt>
            <dd>{format.dateTime(account.createdAt, "eventCardDate")}</dd>
          </div>
          <div>
            <dt className="text-sm text-muted-foreground">{t("profileStatus")}</dt>
            <dd>{account.profileCompletedAt ? t("complete") : t("incomplete")}</dd>
          </div>
          <div>
            <dt className="text-sm text-muted-foreground">{t("registrations")}</dt>
            <dd>{format.number(account.registrationCount)}</dd>
          </div>
          <div>
            <dt className="text-sm text-muted-foreground">{t("events")}</dt>
            <dd>{format.number(account.eventCount)}</dd>
          </div>
          <div>
            <dt className="text-sm text-muted-foreground">{t("organizer")}</dt>
            <dd>
              {account.organizer ? (
                <Link
                  className="inline-flex min-h-11 flex-wrap items-center gap-2 wrap-anywhere underline"
                  href={{
                    pathname: "/admin/organizers/[id]",
                    params: { id: account.organizer.id },
                  }}
                >
                  <bdi>{account.organizer.name}</bdi>
                  <StatusBadge
                    status={account.organizer.status}
                    label={organizerLabels[account.organizer.status]}
                  />
                </Link>
              ) : (
                "—"
              )}
            </dd>
          </div>
        </dl>
      </Card>
      <FormMessagesProvider>
        <Card className="gap-3 p-3 sm:p-4">
          <h2 className="font-bold">{t("actions")}</h2>
          <AccountDecisionForm
            key={`${account.id}:${account.role}:${account.suspended}`}
            userId={account.id}
            choices={choices}
            labels={labels}
          />
        </Card>
        {account.organizer && organizerChoice ? (
          <Card className="gap-3 p-3 sm:p-4">
            <h2 className="font-bold">{t("organizerActions")}</h2>
            <OrganizerDecisionForm
              key={account.organizer.status}
              organizerId={account.organizer.id}
              choices={[organizerChoice]}
              labels={labels}
            />
          </Card>
        ) : null}
      </FormMessagesProvider>
      <Card className="gap-3 p-3 sm:p-4">
        <h2 className="font-bold">{t("timeline")}</h2>
        <Timeline
          label={t("timeline")}
          empty={t("emptyTimeline")}
          entries={entries.map((entry) => ({
            id: entry.id,
            label: actions[entry.action] ?? t("auditOther"),
            actor: entry.actorName ?? t("system"),
            at: entry.createdAt.toISOString(),
            atLabel: format.dateTime(entry.createdAt, "eventDateTime"),
            reason: entry.reason,
          }))}
        />
      </Card>
    </div>
  );
}
