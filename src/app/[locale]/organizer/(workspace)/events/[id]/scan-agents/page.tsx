import { ArrowLeftIcon, ScanLineIcon } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { z } from "zod";

import { FormMessagesProvider } from "@/components/forms/form-messages-provider";
import { StatusBadge } from "@/components/status-badge";
import { buttonVariants } from "@/components/ui/button-variants";
import { Card } from "@/components/ui/card";
import {
  InviteAgentForm,
  ResendInviteButton,
  RevokeAgentButton,
} from "@/features/scan/components/staff-form";
import { redirectToOptions } from "@/features/organizers/option-redirect";
import { getScanAgents } from "@/features/scan/staff";
import type { Locale } from "@/lib/config";
import { getAppFormatter } from "@/lib/i18n/format";
import { getPathname, Link } from "@/lib/i18n/navigation";
import { cn } from "@/lib/utils";

const badges = { invited: "pending", active: "approved", revoked: "suspended" } as const;
/** Agents who can scan come first, then pending invitations, then ended access. */
const statusOrder = { active: 0, invited: 1, revoked: 2 } as const;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("scanner");
  return { title: t("agents"), robots: { index: false } };
}

export default async function ScanAgentsPage({
  params,
  searchParams,
}: PageProps<"/[locale]/organizer/events/[id]/scan-agents">) {
  const [{ id }, { before }, locale] = await Promise.all([
    params,
    searchParams,
    getLocale() as Promise<Locale>,
  ]);
  const t = await getTranslations("scanner");
  const statusLabels = { invited: t("invited"), active: t("active"), revoked: t("revoked") };
  if (!z.uuid().safeParse(id).success) notFound();
  const cursor = z.uuid().safeParse(before);
  const view = await getScanAgents(id, cursor.data, locale);
  // Without the QR option the page does not exist: its owner is offered the option.
  if (!view) return redirectToOptions(id, "scan-agents");
  const format = getAppFormatter({ locale });
  return (
    <div className="flex flex-col gap-4">
      <Link
        href={{ pathname: "/organizer/events/[id]/options", params: { id } }}
        aria-label={t("backToOptions")}
        className={cn(buttonVariants({ variant: "icon" }), "lg:hidden")}
      >
        <ArrowLeftIcon aria-hidden className="rtl:-scale-x-100" />
      </Link>
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="lg:flex lg:flex-col lg:gap-1">
          <h1 className="font-display text-h1">{t("agents")}</h1>
          <p className="text-muted-foreground lg:text-sm lg:font-medium">
            <bdi>{view.title}</bdi>
          </p>
        </div>
        <a
          href={getPathname({
            locale,
            href: { pathname: "/scan/[eventId]", params: { eventId: id } },
          })}
          className={cn(buttonVariants(), "self-start lg:h-11 lg:px-4")}
        >
          <ScanLineIcon aria-hidden />
          {t("open")}
        </a>
      </div>
      <div className="flex flex-col gap-4 lg:grid lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:items-start lg:gap-3">
        <FormMessagesProvider>
          <Card className="gap-3 px-4 py-3 lg:order-2 lg:bg-brand-sky lg:p-5 lg:[&_input]:bg-card">
            <h2 className="font-display text-h2 lg:text-[18px]">{t("inviteTitle")}</h2>
            <p className="lg:text-sm">{t("inviteHint")}</p>
            <InviteAgentForm
              eventId={id}
              email={t("email")}
              invite={t("invite")}
              sent={t("inviteSent")}
            />
          </Card>
          {view.staff.length === 0 ? (
            <p className="lg:order-1 lg:rounded-lg lg:bg-card lg:p-5">
              {t("noAgents", { open: t("open") })}
            </p>
          ) : (
            <ul className="flex flex-col gap-2 lg:order-1 lg:gap-0 lg:rounded-lg lg:bg-card lg:px-4.5 lg:py-2">
              {view.staff
                .toSorted((a, b) => statusOrder[a.status] - statusOrder[b.status])
                .map(({ id: staffId, email, status, invitedAt }) => (
                  <li
                    key={staffId}
                    className={cn(
                      "lg:border-b lg:border-muted lg:last:border-b-0",
                      status === "revoked" && "text-muted-foreground",
                    )}
                  >
                    <Card className="gap-2 px-4 py-3 lg:flex-row lg:items-center lg:justify-between lg:gap-3 lg:rounded-none lg:bg-transparent lg:px-3">
                      <div className="flex min-w-0 flex-col gap-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <bdi className="min-w-0 break-all">{email}</bdi>
                          <StatusBadge status={badges[status]} label={statusLabels[status]} />
                        </div>
                        {status === "invited" && (
                          <p className="text-small text-muted-foreground">
                            {t("invitedOn", {
                              date: format.dateTime(invitedAt, "emailDateTime"),
                            })}
                          </p>
                        )}
                      </div>
                      <div className="flex flex-wrap gap-2 lg:shrink-0">
                        {status === "invited" && (
                          <ResendInviteButton
                            eventId={id}
                            staffId={staffId}
                            labels={{
                              button: t("resend"),
                              done: t("resent"),
                              unreachable: t("unreachable"),
                            }}
                          />
                        )}
                        {status !== "revoked" && (
                          <RevokeAgentButton
                            eventId={id}
                            staffId={staffId}
                            labels={{
                              button: t("revoke"),
                              title: t("revokeTitle", { email }),
                              text: t("revokeText"),
                              confirm: t("revokeConfirm"),
                              pending: t("revokePending"),
                              keep: t("keep"),
                              done: t("revokeDone"),
                              unreachable: t("unreachable"),
                            }}
                          />
                        )}
                      </div>
                    </Card>
                  </li>
                ))}
            </ul>
          )}
        </FormMessagesProvider>
      </div>
      {(view.next || cursor.success) && (
        <nav aria-label={t("pages")} className="flex flex-wrap gap-x-4 gap-y-2 text-small">
          {cursor.success && (
            <Link
              href={{ pathname: "/organizer/events/[id]/scan-agents", params: { id } }}
              className="font-semibold underline underline-offset-4"
            >
              {t("newest")}
            </Link>
          )}
          {view.next && (
            <Link
              className="font-semibold underline underline-offset-4"
              href={{
                pathname: "/organizer/events/[id]/scan-agents",
                params: { id },
                query: { before: view.next },
              }}
            >
              {t("older")}
            </Link>
          )}
        </nav>
      )}
    </div>
  );
}
