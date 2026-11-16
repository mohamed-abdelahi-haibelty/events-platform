import { ArrowLeftIcon, ExternalLinkIcon, FileTextIcon, InfoIcon } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";

import { Timeline } from "@/components/admin/timeline";
import { FormMessagesProvider } from "@/components/forms/form-messages-provider";
import { CloudImage } from "@/components/media/cloud-image";
import { StatusBadge } from "@/components/status-badge";
import { Card } from "@/components/ui/card";
import { listAuditTimeline } from "@/features/admin/queries";
import { ClaimDecisionForm } from "@/features/claims/components/claim-decision-form";
import { approvalRefusal } from "@/features/claims/lib/rules";
import { getClaimForReview } from "@/features/claims/review-queries";
import { getReviewLabels } from "@/features/organizers/components/review-labels";
import { DEFAULT_TIME_ZONE, type Locale } from "@/lib/config";
import { getAppFormatter } from "@/lib/i18n/format";
import { Link } from "@/lib/i18n/navigation";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("claims.review");
  return { title: t("title") };
}

const AUDIT_KEYS = {
  "claim.submitted": "submitted",
  "claim.approved": "approved",
  "claim.rejected": "rejected",
  "claim.superseded": "superseded",
  "claim_evidence.viewed": "evidenceViewed",
} as const;
const CLAIM_BADGE = { pending: "pending", approved: "approved", rejected: "rejected" } as const;

/**
 * One claim: the event, the claiming organizer (and whether they are verified), the
 * message and evidence, then approve (transfer) or refuse. Registrations of the event
 * appear as a count only.
 */
export default async function AdminClaimReviewPage({
  params,
}: PageProps<"/[locale]/admin/claims/[id]">) {
  const { id } = await params;
  const locale = (await getLocale()) as Locale;
  const [claim, timeline] = await Promise.all([
    getClaimForReview(id, locale),
    listAuditTimeline("event_claim", id),
  ]);
  if (!claim) notFound();
  const t = await getTranslations("claims.review");
  const tAudit = await getTranslations("claims.audit");
  const tModes = await getTranslations("seededEvents.button.modes");
  const organizerLabels = await getReviewLabels();
  const format = getAppFormatter({ locale, timeZone: DEFAULT_TIME_ZONE });
  const statuses = {
    pending: t("statuses.pending"),
    approved: t("statuses.approved"),
    rejected: t("statuses.rejected"),
  };
  const auditLabels: Record<(typeof AUDIT_KEYS)[keyof typeof AUDIT_KEYS], string> = {
    submitted: tAudit("submitted"),
    approved: tAudit("approved"),
    rejected: tAudit("rejected"),
    superseded: tAudit("superseded"),
    evidenceViewed: tAudit("evidenceViewed"),
  };
  const modes = {
    register: tModes("register"),
    external_link: tModes("external_link"),
    contact: tModes("contact"),
    none: tModes("none"),
  };
  const { event, organizer } = claim;
  const refusal = approvalRefusal({
    claimStatus: claim.status,
    eventOrganizerId: event.organizerId,
    organizerStatus: organizer.status,
  });
  const canDecide = claim.status === "pending";
  const choices = [
    ...(refusal ? [] : [{ value: "approve", label: t("approve"), tone: "approve" as const }]),
    { value: "reject", label: t("reject"), tone: "reject" as const },
  ];
  const eventDate = getAppFormatter({ locale, timeZone: event.timezone }).dateTime(
    event.startsAt,
    "eventCardDate",
  );

  return (
    <div className="flex flex-col gap-gutter lg:gap-4">
      <Link
        href={{ pathname: "/admin/events", query: { tab: "pending" } }}
        className="flex min-h-11 w-fit items-center gap-2 rounded-sm text-sm font-semibold focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      >
        <ArrowLeftIcon aria-hidden className="size-4.5 rtl:-scale-x-100" />
        {t("back")}
      </Link>
      <div className="grid items-start gap-gutter lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] lg:gap-4">
        <Card className="gap-4 p-3 lg:p-5">
          <header className="flex flex-wrap items-start justify-between gap-3">
            <h1 className="font-display text-h1">{t("title")}</h1>
            <StatusBadge status={CLAIM_BADGE[claim.status]} label={statuses[claim.status]} />
          </header>
          <div className="flex items-center gap-3">
            {event.coverPublicId ? (
              <CloudImage
                family="cover"
                publicId={event.coverPublicId}
                alt=""
                sizes="96px"
                className="aspect-video w-24 shrink-0 rounded-sm object-cover"
              />
            ) : null}
            <div className="flex min-w-0 flex-col gap-0.5">
              <p className="font-bold break-words" dir="auto">
                {event.title}
              </p>
              <p className="text-sm text-muted-foreground">
                {t("requestedBy", {
                  name: `⁨${organizer.name}⁩`,
                  status: organizerLabels.statuses[organizer.status],
                })}
              </p>
              <p className="text-xs text-muted-foreground">
                {[eventDate, event.sourceLabel, modes[event.ctaMode]].filter(Boolean).join(" · ")}
              </p>
            </div>
          </div>
          <blockquote
            className="rounded-md bg-muted px-3 py-2.5 text-sm whitespace-pre-line"
            dir="auto"
          >
            {claim.message}
          </blockquote>
          {claim.hasEvidence ? (
            <a
              href={`/api/claim-evidence/${claim.id}`}
              target="_blank"
              rel="noopener noreferrer"
              className="flex min-h-11 items-center gap-2 rounded-md bg-muted px-3 text-sm font-semibold"
            >
              <FileTextIcon aria-hidden className="size-4.5 shrink-0" />
              <span className="flex-1">{t("evidence")}</span>
              <span className="underline underline-offset-4">{t("openEvidence")}</span>
              <span className="sr-only">{t("newTab")}</span>
            </a>
          ) : (
            <p className="text-sm text-muted-foreground">{t("noEvidence")}</p>
          )}

          {claim.status === "rejected" && claim.decisionReason ? (
            <section className="flex flex-col gap-1 rounded-md bg-muted px-3 py-2.5">
              <h2 className="text-xs text-muted-foreground">{t("reasonGiven")}</h2>
              <p className="text-sm font-semibold whitespace-pre-line" dir="auto">
                {claim.decisionReason}
              </p>
            </section>
          ) : null}

          {canDecide ? (
            <section className="flex flex-col gap-2">
              <h2 className="text-body font-bold">{t("decision")}</h2>
              <p className="flex items-start gap-2 rounded-md bg-brand-sky px-3 py-2.5 text-sm font-medium">
                <InfoIcon aria-hidden className="mt-0.5 size-4.5 shrink-0" />
                {refusal === "ORGANIZER_NOT_APPROVED"
                  ? t("organizerFirst")
                  : refusal === "EVENT_NOT_CLAIMABLE"
                    ? t("alreadyClaimed")
                    : t("transferNote", { count: event.registeredCount })}
              </p>
              {claim.otherPendingClaims > 0 && !refusal ? (
                <p className="text-sm text-muted-foreground">
                  {t("othersRefused", { count: claim.otherPendingClaims })}
                </p>
              ) : null}
              <FormMessagesProvider>
                <ClaimDecisionForm
                  claimId={claim.id}
                  choices={choices}
                  switchLabel={
                    !refusal && event.ctaMode !== "register"
                      ? { label: t("switchToRegister"), hint: t("switchHint") }
                      : null
                  }
                  labels={{
                    reason: t("reason"),
                    reasonPlaceholder: t("reasonPlaceholder"),
                    pending: t("pending"),
                    done: t("done"),
                  }}
                />
              </FormMessagesProvider>
            </section>
          ) : null}
        </Card>

        <div className="flex flex-col gap-gutter lg:gap-4">
          <Card className="gap-2 p-3 lg:p-4">
            <h2 className="text-body font-bold">{t("organizer")}</h2>
            <p className="flex flex-wrap items-center gap-2 text-sm font-bold" dir="auto">
              {organizer.name}
              <StatusBadge
                status={organizer.status}
                label={organizerLabels.statuses[organizer.status]}
              />
            </p>
            <Link
              href={{ pathname: "/admin/organizers/[id]", params: { id: organizer.id } }}
              className="inline-flex min-h-11 items-center text-sm font-semibold underline underline-offset-4"
            >
              {t("openOrganizer")}
            </Link>
            <Link
              href={{ pathname: "/events/[slug]", params: { slug: event.slug } }}
              className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold underline underline-offset-4"
            >
              {t("publicPage")}
              <ExternalLinkIcon aria-hidden className="size-4" />
            </Link>
          </Card>
          <Card className="gap-3 p-3 lg:p-4">
            <h2 className="text-body font-bold">{t("history")}</h2>
            <Timeline
              label={t("history")}
              empty={t("historyEmpty")}
              entries={timeline.map((entry) => ({
                id: entry.id,
                label:
                  entry.action in AUDIT_KEYS
                    ? auditLabels[AUDIT_KEYS[entry.action as keyof typeof AUDIT_KEYS]]
                    : tAudit("other"),
                actor: entry.actorName || t("unknownActor"),
                at: entry.createdAt.toISOString(),
                atLabel: format.dateTime(entry.createdAt, "adminDateTime"),
                reason: entry.reason,
              }))}
            />
          </Card>
        </div>
      </div>
    </div>
  );
}
