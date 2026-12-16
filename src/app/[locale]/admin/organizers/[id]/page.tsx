import { ArrowLeftIcon, ArrowRightIcon, ExternalLinkIcon, FileTextIcon } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";

import { Timeline } from "@/components/admin/timeline";
import { FormMessagesProvider } from "@/components/forms/form-messages-provider";
import { StatusBadge } from "@/components/status-badge";
import { Card } from "@/components/ui/card";
import {
  OrganizerDecisionForm,
  OrganizerNameDecisionForm,
} from "@/features/organizers/components/organizer-decision-form";
import { getReviewLabels } from "@/features/organizers/components/review-labels";
import { decisionsFor, type OrganizerDecision } from "@/features/organizers/lib/decision";
import {
  getNextOrganizerToReview,
  getOrganizerReview,
  listOrganizerTimeline,
} from "@/features/organizers/review-queries";
import { localizedName } from "@/features/taxonomy/lib/names";
import { listCities } from "@/features/taxonomy/queries";
import { DEFAULT_TIME_ZONE, type Locale } from "@/lib/config";
import { getAppFormatter } from "@/lib/i18n/format";
import { Link } from "@/lib/i18n/navigation";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("admin.organizers");
  return { title: t("title") };
}

/**
 * One labelled value. A missing value is muted; `href` makes it a link (mail, phone,
 * website) so the administrator can reach the organization from the review.
 */
function Detail({
  label,
  value,
  empty,
  href,
}: {
  label: string;
  value: string | null;
  empty: string;
  href?: string | null;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5 rounded-md bg-muted px-3 py-2.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      {value === null ? (
        <dd className="text-sm text-muted-foreground">{empty}</dd>
      ) : (
        <dd className="text-sm font-bold break-words" dir="auto">
          {href ? (
            // mailto:, tel: or an https website: ordinary links, not app routes.
            <a href={href} className="underline underline-offset-4">
              {value}
            </a>
          ) : (
            value
          )}
        </dd>
      )}
    </div>
  );
}

const safeWebsite = (url: string | null) => (url?.startsWith("https://") ? url : null);

const AUDIT_KEYS = {
  "organizer.application_submitted": "applicationSubmitted",
  "organizer.application_resubmitted": "applicationResubmitted",
  "organizer.approved": "approved",
  "organizer.rejected": "rejected",
  "organizer.suspended": "suspended",
  "organizer.reinstated": "reinstated",
  "organizer.renamed": "renamed",
  "organizer.name_change_requested": "nameChangeRequested",
  "organizer.name_change_refused": "nameChangeRefused",
} as const;

export default async function AdminOrganizerReviewPage({
  params,
}: PageProps<"/[locale]/admin/organizers/[id]">) {
  const { id } = await params;
  const locale = (await getLocale()) as Locale;
  const [review, timeline, nextId] = await Promise.all([
    getOrganizerReview(id),
    listOrganizerTimeline(id),
    getNextOrganizerToReview(id),
  ]);
  if (!review) notFound();
  const [labels, cities] = await Promise.all([getReviewLabels(), listCities()]);
  const t = await getTranslations("admin.review");
  const tAudit = await getTranslations("admin.audit");
  const format = getAppFormatter({ locale, timeZone: DEFAULT_TIME_ZONE });
  const city = cities.find((entry) => entry.id === review.cityId);
  const none = t("none");
  const auditLabels: Record<(typeof AUDIT_KEYS)[keyof typeof AUDIT_KEYS], string> = {
    applicationSubmitted: tAudit("applicationSubmitted"),
    applicationResubmitted: tAudit("applicationResubmitted"),
    approved: tAudit("approved"),
    rejected: tAudit("rejected"),
    suspended: tAudit("suspended"),
    reinstated: tAudit("reinstated"),
    renamed: tAudit("renamed"),
    nameChangeRequested: tAudit("nameChangeRequested"),
    nameChangeRefused: tAudit("nameChangeRefused"),
  };
  const decisionLabels: Record<OrganizerDecision, string> = {
    approve: t("approve"),
    reject: t("reject"),
    suspend: t("suspend"),
    reinstate: t("reinstate"),
  };
  const decisions = decisionsFor(review.status);
  // Refusing, suspending and reinstating need a reason and a second press.
  const confirmations: Partial<Record<OrganizerDecision, { title: string; consequence: string }>> =
    {
      reject: {
        title: t("confirmStep.reject.title", { name: review.name }),
        consequence: t("confirmStep.reject.consequence"),
      },
      suspend: {
        title: t("confirmStep.suspend.title", { name: review.name }),
        consequence: t("confirmStep.suspend.consequence"),
      },
      reinstate: {
        title: t("confirmStep.reinstate.title", { name: review.name }),
        consequence: t("confirmStep.reinstate.consequence"),
      },
    };
  const next = nextId
    ? {
        href: { pathname: "/admin/organizers/[id]" as const, params: { id: nextId } },
        label: t("nextRequest"),
      }
    : null;
  const initials = review.name
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word.slice(0, 1).toUpperCase())
    .join("");

  return (
    <div className="flex flex-col gap-gutter lg:gap-4">
      <Link
        href="/admin/organizers"
        className="flex min-h-11 w-fit items-center gap-2 rounded-sm text-sm font-semibold focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      >
        <ArrowLeftIcon aria-hidden className="size-4.5 rtl:-scale-x-100" />
        {t("back")}
      </Link>
      {/* Phone order: identity and details, applicant, documents and decision, history. */}
      <div className="grid items-start gap-gutter lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] lg:gap-4">
        <Card className="gap-4 p-3 lg:col-start-1 lg:row-start-1 lg:p-5">
          <header className="flex flex-wrap items-start gap-3">
            <span
              aria-hidden
              className="flex size-14 shrink-0 items-center justify-center rounded-md bg-primary font-display text-xl font-extrabold text-brand-lime"
            >
              {initials}
            </span>
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <h1 className="font-display text-h1 break-words">{review.name}</h1>
              <p className="text-sm text-muted-foreground">
                {t("submitted", {
                  date: format.dateTime(review.createdAt, "adminDateTime"),
                  name: review.applicant.name,
                })}
              </p>
            </div>
            <StatusBadge status={review.status} label={labels.statuses[review.status]} />
          </header>

          <dl className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            <Detail
              label={t("website")}
              value={review.websiteUrl}
              empty={none}
              href={safeWebsite(review.websiteUrl)}
            />
            <Detail
              label={t("contactEmail")}
              value={review.contactEmail}
              empty={none}
              href={review.contactEmail && `mailto:${review.contactEmail}`}
            />
            <Detail
              label={t("contactPhone")}
              value={review.contactPhone}
              empty={none}
              href={review.contactPhone && `tel:${review.contactPhone}`}
            />
            <Detail
              label={t("city")}
              value={city ? localizedName(city, locale) : null}
              empty={none}
            />
            <Detail
              label={t("type")}
              value={review.organizationType ? labels.types[review.organizationType] : null}
              empty={none}
            />
          </dl>

          <section className="flex flex-col gap-1">
            <h2 className="text-body font-bold">{t("presentation")}</h2>
            <p className="text-sm whitespace-pre-line text-muted-foreground" dir="auto">
              {review.description ?? none}
            </p>
          </section>
          {review.status === "approved" ? (
            <Link
              href={{ pathname: "/organizers/[slug]", params: { slug: review.slug } }}
              className="inline-flex min-h-11 w-fit items-center gap-1 text-sm font-semibold underline underline-offset-4"
            >
              {t("publicPage")}
              <ExternalLinkIcon aria-hidden className="size-4" />
            </Link>
          ) : null}
        </Card>

        <Card className="gap-2 p-3 lg:col-start-2 lg:row-start-1 lg:p-4">
          <h2 className="text-body font-bold">{t("applicant")}</h2>
          <dl className="grid gap-2">
            <Detail label={t("applicantName")} value={review.applicant.name} empty={none} />
            <Detail
              label={t("applicantEmail")}
              value={review.applicant.email}
              empty={none}
              href={`mailto:${review.applicant.email}`}
            />
            <Detail
              label={t("applicantPhone")}
              value={review.applicant.phone}
              empty={none}
              href={review.applicant.phone && `tel:${review.applicant.phone}`}
            />
          </dl>
        </Card>

        <Card className="gap-4 p-3 lg:col-start-1 lg:row-start-2 lg:p-5">
          <section className="flex flex-col gap-2">
            <h2 className="text-body font-bold">{t("documents")}</h2>
            {review.documents.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t("noDocuments")}</p>
            ) : (
              <ul className="grid grid-cols-2 gap-2 lg:grid-cols-3">
                {review.documents.map((document, index) => (
                  <li key={document.id}>
                    {/* A route handler, not a page: an ordinary link (opens a new tab). */}
                    <a
                      href={`/api/private-documents/${document.id}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex min-h-24 flex-col items-center justify-center gap-1.5 rounded-md bg-muted p-3 text-center focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                    >
                      <FileTextIcon aria-hidden className="size-6" />
                      <span className="text-sm font-bold">
                        {t("document", { number: String(index + 1) })}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {t("documentMeta", {
                          format: document.format.toUpperCase(),
                          date: format.dateTime(document.createdAt, "eventCardDate"),
                        })}
                      </span>
                    </a>
                  </li>
                ))}
              </ul>
            )}
            {review.documents.length > 0 ? (
              <p className="text-xs text-muted-foreground">{t("documentHint")}</p>
            ) : null}
          </section>

          {review.nameRequest ? (
            <section className="flex flex-col gap-2 rounded-md bg-brand-peach p-3 lg:p-4">
              <h2 className="text-body font-bold">{t("nameChange.title")}</h2>
              <dl className="grid gap-2 sm:grid-cols-2">
                <Detail label={t("nameChange.current")} value={review.name} empty={none} />
                <Detail
                  label={t("nameChange.requested")}
                  value={review.nameRequest.name}
                  empty={none}
                />
              </dl>
              <div className="flex flex-col gap-0.5">
                <h3 className="text-xs text-muted-foreground">{t("nameChange.reason")}</h3>
                <p className="text-sm whitespace-pre-line" dir="auto">
                  {review.nameRequest.reason}
                </p>
              </div>
              <FormMessagesProvider>
                <OrganizerNameDecisionForm
                  requestId={review.nameRequest.id}
                  choices={[
                    { value: "approve", label: t("nameChange.approve"), tone: "approve" },
                    {
                      value: "refuse",
                      label: t("nameChange.refuse"),
                      tone: "reject",
                      confirm: {
                        title: t("nameChange.confirmRefuse.title", {
                          name: review.nameRequest.name,
                        }),
                        consequence: t("nameChange.confirmRefuse.consequence"),
                      },
                    },
                  ]}
                  labels={{
                    reason: t("nameChange.refuseReason"),
                    reasonPlaceholder: t("reasonPlaceholder"),
                    pending: t("pending"),
                    done: t("nameChange.done"),
                    reasonMissing: t("reasonMissing"),
                    back: t("cancelConfirm"),
                  }}
                />
              </FormMessagesProvider>
            </section>
          ) : null}

          <section className="flex flex-col gap-2">
            <h2 className="text-body font-bold">{t("decision")}</h2>
            {decisions.length === 0 ? (
              <div className="flex flex-col gap-1">
                <p className="text-sm text-muted-foreground">{t("noDecision")}</p>
                {next ? (
                  <Link
                    href={next.href}
                    className="inline-flex min-h-11 w-fit items-center gap-1.5 text-sm font-semibold underline underline-offset-4"
                  >
                    {next.label}
                    <ArrowRightIcon aria-hidden className="size-4 rtl:-scale-x-100" />
                  </Link>
                ) : null}
              </div>
            ) : (
              <FormMessagesProvider>
                <OrganizerDecisionForm
                  organizerId={review.id}
                  choices={decisions.map((decision) => ({
                    value: decision,
                    label: decisionLabels[decision],
                    tone: decision === "approve" || decision === "reinstate" ? "approve" : "reject",
                    confirm: confirmations[decision],
                  }))}
                  labels={{
                    reason: t("decisionReason"),
                    reasonPlaceholder: t("reasonPlaceholder"),
                    pending: t("pending"),
                    done: t("done"),
                    reasonMissing: t("reasonMissing"),
                    back: t("cancelConfirm"),
                  }}
                  next={next}
                />
              </FormMessagesProvider>
            )}
          </section>
        </Card>

        <Card className="gap-3 p-3 lg:col-start-2 lg:row-start-2 lg:p-4">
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
              actor:
                entry.actorRole === "system"
                  ? t("system")
                  : entry.actorName ||
                    (entry.actorRole === "admin" ? t("administrator") : t("unknownActor")),
              at: entry.createdAt.toISOString(),
              atLabel: format.dateTime(entry.createdAt, "adminDateTime"),
              reason: entry.reason,
            }))}
          />
        </Card>
      </div>
    </div>
  );
}
