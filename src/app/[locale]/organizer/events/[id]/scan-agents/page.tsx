import { ArrowLeftIcon, ScanLineIcon } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { z } from "zod";

import { FormMessagesProvider } from "@/components/forms/form-messages-provider";
import { StatusBadge } from "@/components/status-badge";
import { buttonVariants } from "@/components/ui/button-variants";
import { Card } from "@/components/ui/card";
import { InviteAgentForm, RevokeAgentForm } from "@/features/scan/components/staff-form";
import { getScanAgents } from "@/features/scan/staff";
import type { Locale } from "@/lib/config";
import { getPathname, Link } from "@/lib/i18n/navigation";

const badges = { invited: "pending", active: "approved", revoked: "suspended" } as const;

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
  if (!view) notFound();
  return (
    <div className="flex flex-col gap-4">
      <Link
        href={{ pathname: "/organizer/events/[id]/options", params: { id } }}
        aria-label={t("backToOptions")}
        className={buttonVariants({ variant: "icon" })}
      >
        <ArrowLeftIcon aria-hidden className="rtl:-scale-x-100" />
      </Link>
      <div>
        <h1 className="font-display text-h1">{t("agents")}</h1>
        <p className="text-muted-foreground">
          <bdi>{view.title}</bdi>
        </p>
      </div>
      <a
        href={getPathname({
          locale,
          href: { pathname: "/scan/[eventId]", params: { eventId: id } },
        })}
        className={buttonVariants({ variant: "secondary" })}
      >
        <ScanLineIcon aria-hidden />
        {t("open")}
      </a>
      <FormMessagesProvider>
        <Card className="gap-3 px-4 py-3">
          <h2 className="font-display text-h2">{t("inviteTitle")}</h2>
          <p>{t("inviteHint")}</p>
          <InviteAgentForm eventId={id} email={t("email")} invite={t("invite")} />
        </Card>
        {view.staff.length === 0 ? (
          <p>{t("noAgents")}</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {view.staff.map(({ id: staffId, email, status }) => (
              <li key={staffId}>
                <Card className="gap-2 px-4 py-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <bdi className="min-w-0 break-all">{email}</bdi>
                    <StatusBadge status={badges[status]} label={statusLabels[status]} />
                  </div>
                  {status !== "revoked" && (
                    <RevokeAgentForm eventId={id} staffId={staffId} label={t("revoke")} />
                  )}
                </Card>
              </li>
            ))}
          </ul>
        )}
      </FormMessagesProvider>
      {view.next && (
        <Link
          href={{
            pathname: "/organizer/events/[id]/scan-agents",
            params: { id },
            query: { before: view.next },
          }}
        >
          {t("older")}
        </Link>
      )}
    </div>
  );
}
