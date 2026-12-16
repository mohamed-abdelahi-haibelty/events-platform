import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import type { DecisionChoice } from "@/components/admin/decision-panel";
import { FormMessagesProvider } from "@/components/forms/form-messages-provider";
import { CopyButton } from "@/components/admin/copy-button";
import { Timeline } from "@/components/admin/timeline";
import { StatusBadge } from "@/components/status-badge";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { getAccountForAdmin } from "@/features/admin/account-queries";
import { AccountDecisionForm } from "@/features/admin/components/account-decision-form";
import { OrganizerDecisionForm } from "@/features/organizers/components/organizer-decision-form";
import { listAuditTimeline } from "@/features/admin/queries";
import { getReviewLabels } from "@/features/organizers/components/review-labels";
import { formatPhoneForDisplay } from "@/features/profile/lib/phone";
import { ADMIN } from "@/lib/config";
import { getAppFormatter } from "@/lib/i18n/format";
import { Link } from "@/lib/i18n/navigation";

/** A suspension is the exception an administrator must see first: it carries the strong tone. */
const SUSPENDED_EMPHASIS = "bg-destructive text-destructive-foreground";

/** Cards whose decisions reach someone else: a quiet red frame, without shouting. */
const CONSEQUENTIAL = "gap-3 border border-destructive/30 p-3 sm:p-4";

function FactGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <h3 className="text-sm font-bold">{title}</h3>
      <dl className="flex flex-col gap-3">{children}</dl>
    </section>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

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
  const name = account.name;
  const accountChoices: DecisionChoice[] = account.isViewer
    ? []
    : [
        account.suspended
          ? {
              value: "reactivate",
              label: t("reactivate"),
              tone: "approve",
              confirm: {
                title: t("confirmReactivate", { name }),
                consequence: t("reactivateEffect"),
              },
            }
          : {
              value: "suspend",
              label: t("suspend"),
              tone: "reject",
              confirm: { title: t("confirmSuspend", { name }), consequence: t("suspendEffect") },
            },
      ];
  const roleChoices: DecisionChoice[] = [];
  if (account.role !== "admin")
    roleChoices.push({
      value: "grant_admin",
      label: t("grant"),
      tone: "neutral",
      confirm: { title: t("confirmGrant", { name }), consequence: t("grantEffect") },
    });
  if (account.role === "admin" && !account.isViewer)
    roleChoices.push({
      value: "revoke_admin",
      label: t("revoke"),
      tone: "reject",
      confirm: { title: t("confirmRevoke", { name }), consequence: t("revokeEffect") },
    });
  const organizerName = account.organizer?.name ?? "";
  const organizerChoice: DecisionChoice | null =
    account.organizer?.status === "approved"
      ? {
          value: "suspend",
          label: t("suspendOrganizer"),
          tone: "reject",
          confirm: {
            title: t("confirmSuspendOrganizer", { name: organizerName }),
            consequence: t("suspendOrganizerEffect"),
          },
        }
      : account.organizer?.status === "suspended"
        ? {
            value: "reinstate",
            label: t("reinstateOrganizer"),
            tone: "approve",
            confirm: {
              title: t("confirmReinstateOrganizer", { name: organizerName }),
              consequence: t("reinstateOrganizerEffect"),
            },
          }
        : null;
  const common = {
    reasonPlaceholder: t("reasonPlaceholder"),
    pending: t("pending"),
    done: t("saved"),
    back: t("back"),
    reasonMissing: t("reasonMissing"),
  };
  const accessLabels = { ...common, reason: t("reasonAccess") };
  const roleLabels = { ...common, reason: t("reasonRole") };
  const organizerLabels_ = { ...common, reason: t("reasonOrganizer") };
  const suspension = account.suspended
    ? entries.find((entry) => entry.action === "account.suspended")
    : undefined;
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <Link
        href="/admin/accounts"
        className="inline-flex min-h-11 items-center justify-self-start underline"
      >
        {t("title")}
      </Link>
      <div className="flex flex-col gap-2">
        <h1 className="font-display text-h1 wrap-anywhere">
          <bdi>{account.name}</bdi>
        </h1>
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge
            status={account.suspended ? "suspended" : "approved"}
            label={account.suspended ? t("suspended") : t("active")}
            className={account.suspended ? SUSPENDED_EMPHASIS : ""}
          />
          <Badge variant={account.role === "admin" ? "default" : "muted"} className="h-6 px-2.5">
            {account.role === "admin" ? t("admin") : t("participant")}
          </Badge>
          {account.isViewer ? (
            <Badge variant="sponsor" className="h-6 px-2.5">
              {t("you")}
            </Badge>
          ) : null}
        </div>
        {account.suspended ? (
          <div role="note" className="rounded-md bg-destructive/10 p-3 text-sm">
            <p className="font-semibold">
              {suspension
                ? t("suspendedSince", {
                    date: format.dateTime(suspension.createdAt, "eventDateTime"),
                    actor: suspension.actorName ?? t("system"),
                  })
                : t("suspended")}
            </p>
            {suspension?.reason ? (
              <p className="mt-1" dir="auto">
                {t("suspendedReason", { reason: suspension.reason })}
              </p>
            ) : null}
          </div>
        ) : null}
      </div>
      <Card className="gap-4 p-3 sm:p-4">
        <div className="flex flex-wrap items-center justify-between gap-x-4">
          <h2 className="font-bold">{t("profile")}</h2>
          <Link
            href={{
              pathname: "/admin/audit-log",
              query: { entityType: "user", entity: account.id },
            }}
            className="inline-flex min-h-11 items-center text-sm font-semibold underline underline-offset-4"
          >
            {t("openLog")}
          </Link>
        </div>
        <div className="grid gap-5 lg:grid-cols-3">
          <FactGroup title={t("groups.identity")}>
            <Fact label={t("email")}>
              <span className="flex items-center gap-2">
                <bdi className="min-w-0 wrap-anywhere">{account.email}</bdi>
                <CopyButton
                  value={account.email}
                  label={t("copyEmail")}
                  copiedLabel={t("copied")}
                />
              </span>
            </Fact>
            <Fact label={t("phone")}>
              {account.phone ? (
                <span className="flex items-center gap-2">
                  <bdi className="tabular-nums">{formatPhoneForDisplay(account.phone)}</bdi>
                  <CopyButton
                    value={account.phone}
                    label={t("copyPhone")}
                    copiedLabel={t("copied")}
                  />
                </span>
              ) : (
                "—"
              )}
            </Fact>
          </FactGroup>
          <FactGroup title={t("groups.status")}>
            <Fact label={t("created")}>{format.dateTime(account.createdAt, "eventCardDate")}</Fact>
            <Fact label={t("profileStatus")}>
              {account.profileCompletedAt ? t("complete") : t("incomplete")}
            </Fact>
            <Fact label={t("organizer")}>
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
            </Fact>
          </FactGroup>
          <FactGroup title={t("groups.activity")}>
            <Fact label={t("registrations")}>{format.number(account.registrationCount)}</Fact>
            <Fact label={t("eventsCreated")}>{format.number(account.eventCount)}</Fact>
          </FactGroup>
        </div>
      </Card>
      <FormMessagesProvider>
        <Card className={account.isViewer ? "gap-3 p-3 sm:p-4" : CONSEQUENTIAL}>
          <h2 className="font-bold">{t("actions")}</h2>
          {account.isViewer ? (
            <p className="text-sm text-muted-foreground">{t("selfNote")}</p>
          ) : (
            <div className="max-w-2xl">
              <AccountDecisionForm
                key={`${account.id}:access`}
                userId={account.id}
                choices={accountChoices}
                labels={accessLabels}
              />
            </div>
          )}
        </Card>
        {roleChoices.length > 0 ? (
          <Card className={CONSEQUENTIAL}>
            <h2 className="font-bold">{t("roleCard")}</h2>
            <div className="max-w-2xl">
              <AccountDecisionForm
                key={`${account.id}:role`}
                userId={account.id}
                choices={roleChoices}
                labels={roleLabels}
              />
            </div>
          </Card>
        ) : null}
        {account.organizer && organizerChoice ? (
          <Card className={CONSEQUENTIAL}>
            <h2 className="font-bold">{t("organizerActions")}</h2>
            <div className="max-w-2xl">
              <OrganizerDecisionForm
                key={account.organizer.id}
                organizerId={account.organizer.id}
                choices={[organizerChoice]}
                labels={organizerLabels_}
              />
            </div>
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
