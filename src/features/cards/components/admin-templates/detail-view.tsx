import { ArrowLeftIcon, CircleCheckIcon, TriangleAlertIcon } from "lucide-react";
import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";

import { CallCell } from "@/components/admin/call-links";
import { CopyButton } from "@/components/admin/copy-button";
import { OutcomeNotice } from "@/components/admin/outcome-notice";
import { CloudImage } from "@/components/media/cloud-image";
import { buttonVariants } from "@/components/ui/button-variants";
import { formatPhoneForDisplay } from "@/features/profile/lib/phone";
import type { Locale } from "@/lib/config";
import { getAppFormatter } from "@/lib/i18n/format";
import { Link } from "@/lib/i18n/navigation";

import type { getBriefForTemplate } from "../../artwork-queries";
import { DEFAULT_CARD_DESIGN } from "../../lib/template";
import type {
  AdminTemplate,
  getStandardTemplate,
  listTemplateOrganizers,
  TemplateEvent,
} from "../../template-queries";
import {
  AssignEventsForm,
  DuplicateButton,
  RestoreStandardButton,
  StandardGate,
  UnassignButton,
  WithdrawReviewButton,
  type AssignChoice,
} from "../admin-template-actions";
import { SendForReview, TemplateEditor } from "../template-editor";
import { TemplatePreview } from "../template-preview";
import { previewSamples } from "./preview-data";
import { StageBadge } from "./stage-badge";

const DONE = [
  "saved",
  "sent",
  "withdrawn",
  "assigned",
  "unassigned",
  "duplicated",
  "restored",
  "standardSaved",
] as const;
type Done = (typeof DONE)[number];
const LINK = "font-semibold underline underline-offset-4";
const PANEL = "flex min-w-0 flex-col gap-3 rounded-lg bg-card p-tile";

async function Outcome({ done }: { done: string | undefined }) {
  if (!done || !(DONE as readonly string[]).includes(done)) return null;
  const t = await getTranslations("cardTemplates.done");
  const labels: Record<Done, string> = {
    saved: t("saved"),
    sent: t("sent"),
    withdrawn: t("withdrawn"),
    assigned: t("assigned"),
    unassigned: t("unassigned"),
    duplicated: t("duplicated"),
    restored: t("restored"),
    standardSaved: t("standardSaved"),
  };
  return <OutcomeNotice key={done} message={labels[done as Done]} />;
}

async function BackLink() {
  const t = await getTranslations("cardTemplates");
  return (
    <Link
      className="inline-flex min-h-11 w-fit items-center gap-1.5 text-sm font-semibold underline-offset-4 hover:underline"
      href="/admin/templates"
    >
      <ArrowLeftIcon aria-hidden className="size-4 rtl:-scale-x-100" />
      {t("editor.back")}
    </Link>
  );
}

/** "Title · 20 nov. 2026 · Nouakchott", in the event's own time zone. */
function eventLabel(event: TemplateEvent, locale: Locale) {
  const date = getAppFormatter({ locale, timeZone: event.timezone }).dateTime(
    event.startsAt,
    "eventCardDate",
  );
  return [event.title, date, event.cityName].filter(Boolean).join(" · ");
}

/** A new custom design: from scratch, or answering an organizer's brief. */
export async function CreateTemplateView({
  locale,
  organizers,
  brief,
}: {
  locale: Locale;
  organizers: Awaited<ReturnType<typeof listTemplateOrganizers>>;
  brief: Awaited<ReturnType<typeof getBriefForTemplate>>;
}) {
  const t = await getTranslations("cardTemplates");
  const title = (
    <div className="flex flex-col gap-1">
      <BackLink />
      <h1 className="font-display text-h1 text-balance">{t("editor.create")}</h1>
    </div>
  );
  if (organizers.length === 0)
    return (
      <div className="flex flex-col gap-gutter">
        {title}
        <section className={PANEL}>
          <p>{t("editor.noOrganizers")}</p>
          <Link
            href="/admin/options"
            className={buttonVariants({ variant: "secondary", className: "w-fit bg-muted" })}
          >
            {t("editor.optionsLink")}
          </Link>
        </section>
      </div>
    );
  const organizer = brief ? organizers.find((option) => option.value === brief.organizerId) : null;
  const samples = await previewSamples({
    organizer: organizer
      ? { name: organizer.label, logoPublicId: organizer.logoPublicId }
      : undefined,
    locale,
  });
  const briefPanel = brief ? <BriefPanel brief={brief} locale={locale} /> : null;
  return (
    <div className="flex flex-col gap-gutter">
      {title}
      <TemplateEditor
        id={null}
        kind="custom"
        organizerId={brief?.organizerId ?? null}
        organizer={null}
        organizers={organizers}
        name={brief ? `${brief.eventTitle} · ${brief.organizerName}`.slice(0, 100) : ""}
        initial={DEFAULT_CARD_DESIGN}
        samples={samples}
        brief={brief ? { submissionId: brief.id, colors: brief.brief.colors } : undefined}
        beside={briefPanel}
      />
    </div>
  );
}

async function BriefPanel({
  brief,
  locale,
}: {
  brief: NonNullable<Awaited<ReturnType<typeof getBriefForTemplate>>>;
  locale: Locale;
}) {
  const t = await getTranslations("cardTemplates.editor.brief");
  const tArtwork = await getTranslations("cardArtwork.admin");
  const date = getAppFormatter({ locale }).dateTime(brief.createdAt, "eventCardDate");
  return (
    <section className={PANEL} aria-labelledby="brief-title">
      <div className="flex flex-col gap-1">
        <h2 id="brief-title" className="font-display text-h3 font-extrabold">
          {t("title")}
        </h2>
        <p className="text-small text-muted-foreground">
          {t("for", { event: brief.eventTitle, date })}
        </p>
      </div>
      <div className="flex flex-wrap items-start gap-3">
        {brief.brief.logoPublicId ? (
          <div className="w-24 rounded-md bg-muted p-2">
            <CloudImage
              family="logo"
              publicId={brief.brief.logoPublicId}
              alt={tArtwork("logo")}
              sizes="96px"
            />
          </div>
        ) : (
          <p className="text-small text-muted-foreground">{t("noLogo")}</p>
        )}
        <div className="flex flex-wrap gap-2">
          {brief.brief.colors.map((color) => {
            const code = `#${color.toUpperCase()}`;
            return (
              <span
                key={color}
                className="inline-flex items-center gap-1.5 rounded-full bg-muted p-1"
              >
                <span
                  aria-hidden
                  className="size-6 rounded-full shadow-[inset_0_0_0_1px_var(--border)]"
                  style={{ background: code }}
                />
                <bdi dir="ltr" className="font-mono text-small select-all">
                  {code}
                </bdi>
                <CopyButton
                  value={code}
                  label={tArtwork("copyColor", { code })}
                  copiedLabel={tArtwork("copied")}
                  small
                />
              </span>
            );
          })}
        </div>
      </div>
      <p className="text-small">
        <span className="font-semibold">{tArtwork("note")} · </span>
        {brief.brief.note ? (
          <span dir="auto" className="wrap-anywhere">
            {brief.brief.note}
          </span>
        ) : (
          <span className="text-muted-foreground">{tArtwork("noNote")}</span>
        )}
      </p>
      <p className="text-small text-muted-foreground">{t("claim")}</p>
    </section>
  );
}

/** The header of a template: back, name, where it is, and the links around it. */
async function TemplateHeader({
  template,
  title,
  actions,
}: {
  template: AdminTemplate;
  title: string;
  actions?: ReactNode;
}) {
  const t = await getTranslations("cardTemplates");
  return (
    <div className="flex flex-col gap-2">
      <BackLink />
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-2">
          <h1 className="font-display text-h1 text-balance break-words" dir="auto">
            {title}
          </h1>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-small">
            <StageBadge stage={template.kind === "standard" ? "standard" : template.stage} />
            {template.organizerId && template.organizerName ? (
              <Link
                href={{ pathname: "/admin/organizers/[id]", params: { id: template.organizerId } }}
                className={LINK}
              >
                <bdi>{template.organizerName}</bdi>
              </Link>
            ) : null}
            <Link
              href={{
                pathname: "/admin/audit-log",
                query: { entityType: "card_template", entity: template.id },
              }}
              className={LINK}
            >
              {t("detail.audit")}
            </Link>
          </div>
        </div>
        {actions}
      </div>
    </div>
  );
}

/** The organizer's comment, with who, when and for which event, kept beside the preview. */
async function ChangesNote({ template, locale }: { template: AdminTemplate; locale: Locale }) {
  const review = template.review;
  if (review?.status !== "changes_requested") return null;
  const t = await getTranslations("cardTemplates.review");
  const date = getAppFormatter({ locale }).dateTime(review.answeredAt, "eventCardDate");
  return (
    <section className="flex flex-col gap-2 rounded-lg border-2 border-warning bg-card p-tile">
      <p className="flex items-center gap-2 font-bold">
        <TriangleAlertIcon aria-hidden className="size-4.5 text-warning" />
        {t("changesRequested")}
      </p>
      <p className="text-small text-muted-foreground">
        {t("changesFrom", {
          organizer: template.organizerName ?? "—",
          date,
          event: review.eventTitle ?? "—",
        })}
      </p>
      <blockquote dir="auto" className="border-s-4 border-border ps-3 wrap-anywhere">
        {review.comment}
      </blockquote>
      <p className="text-small font-semibold">{t("changesNext")}</p>
    </section>
  );
}

function sendChoices(
  template: AdminTemplate,
  events: readonly TemplateEvent[],
  locale: Locale,
  reasonPending: string,
) {
  const review = template.review;
  const sentFor = review ? events.find((event) => event.id === review.eventId) : undefined;
  return {
    templateId: template.id,
    locked: review
      ? {
          id: review.eventId,
          label: sentFor ? eventLabel(sentFor, locale) : (review.eventTitle ?? "—"),
        }
      : null,
    events: events.map((event) => {
      const waiting = event.reviewStatus === "pending";
      return {
        value: event.id,
        label: eventLabel(event, locale),
        disabled: waiting,
        ...(waiting ? { hint: reasonPending } : {}),
      };
    }),
  };
}

/** A custom design, in whatever state it is. */
export async function CustomTemplateView({
  template,
  events,
  locale,
  done,
}: {
  template: AdminTemplate;
  events: readonly TemplateEvent[];
  locale: Locale;
  done: string | undefined;
}) {
  const t = await getTranslations("cardTemplates");
  const tArtwork = await getTranslations("cardArtwork");
  const format = getAppFormatter({ locale });
  const organizer = template.organizerName
    ? { name: template.organizerName, logoPublicId: template.organizerLogo }
    : null;
  const samples = await previewSamples({ organizer, events, locale });
  const config = template.config;
  const editable = template.stage === "draft" || template.stage === "changes";
  const artwork = config?.version === 2;
  const header = (title: string) => (
    <TemplateHeader
      template={template}
      title={title}
      actions={config ? <DuplicateButton templateId={template.id} /> : null}
    />
  );
  const previewPanel = config ? (
    <section className={PANEL}>
      <h2 className="font-display text-h3 font-extrabold">{t("preview")}</h2>
      <TemplatePreview template={config} samples={samples} />
    </section>
  ) : null;

  if (editable && config?.version === 1) {
    return (
      <div className="flex flex-col gap-gutter">
        {header(t("editor.editTitle", { name: template.name }))}
        <Outcome done={done} />
        <TemplateEditor
          id={template.id}
          kind="custom"
          organizerId={template.organizerId}
          organizer={organizer}
          name={template.name}
          initial={config}
          samples={samples}
          send={sendChoices(template, events, locale, t("review.reasonPending"))}
          beside={<ChangesNote template={template} locale={locale} />}
        />
      </div>
    );
  }

  let main: ReactNode = null;
  if (template.stage === "waiting" && template.review) {
    const review = template.review;
    const sent = format.dateTime(review.sentAt, "eventCardDate");
    main = (
      <section className={PANEL} aria-labelledby="waiting-title">
        <h2 id="waiting-title" className="font-display text-h3 font-extrabold">
          {t("stage.waiting")}
        </h2>
        <p role="status">
          {t.rich("review.pendingFor", {
            date: sent,
            event: review.eventTitle ?? "—",
            link: (chunks) => (
              <Link
                href={{ pathname: "/admin/events/[id]", params: { id: review.eventId } }}
                className={LINK}
              >
                <bdi>{chunks}</bdi>
              </Link>
            ),
          })}
        </p>
        <p className="text-small text-muted-foreground">{t("review.next")}</p>
        <div className="flex flex-col gap-1 rounded-md bg-muted p-3">
          <p className="text-small font-semibold">{t("detail.contact")}</p>
          {template.contact.phone || template.contact.email ? (
            <>
              {template.contact.name ? (
                <bdi className="text-small">{template.contact.name}</bdi>
              ) : null}
              <CallCell
                callee={{
                  name: template.contact.name ?? template.organizerName ?? "",
                  phone: template.contact.phone
                    ? {
                        href: template.contact.phone,
                        label: formatPhoneForDisplay(template.contact.phone),
                      }
                    : null,
                  email: template.contact.email,
                }}
              />
            </>
          ) : (
            <p className="text-small text-muted-foreground">{t("detail.noContact")}</p>
          )}
        </div>
        <WithdrawReviewButton templateId={template.id} />
      </section>
    );
  } else if (template.stage === "approved") {
    const using = events.filter((event) => event.templateId === template.id);
    const others = events.filter((event) => event.templateId !== template.id);
    const choices: AssignChoice[] = others.map((event) => {
      const waiting = event.reviewStatus === "pending";
      const replaces = Boolean(event.templateId && !waiting);
      return {
        value: event.id,
        label: eventLabel(event, locale),
        disabled: waiting,
        replaces,
        ...(waiting
          ? { hint: t("review.reasonPending") }
          : replaces
            ? { hint: t("review.usesOther", { name: event.templateName ?? "—" }) }
            : {}),
      };
    });
    main = (
      <>
        <section className={PANEL} aria-labelledby="used-by-title">
          <h2 id="used-by-title" className="font-display text-h3 font-extrabold">
            {t("review.usedBy")}
          </h2>
          {using.length === 0 ? (
            <p className="text-small text-muted-foreground">{t("review.usedByNone")}</p>
          ) : (
            <ul className="flex flex-col divide-y divide-border">
              {using.map((event) => (
                <li
                  key={event.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-2"
                >
                  <Link
                    href={{ pathname: "/admin/events/[id]", params: { id: event.id } }}
                    className={LINK}
                  >
                    <bdi>{eventLabel(event, locale)}</bdi>
                  </Link>
                  <UnassignButton
                    templateId={template.id}
                    templateName={template.name}
                    eventId={event.id}
                    eventTitle={event.title}
                  />
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className={PANEL} aria-labelledby="assign-title">
          <h2 id="assign-title" className="font-display text-h3 font-extrabold">
            {t("review.assignment")}
          </h2>
          {events.length === 0 ? (
            <p className="text-small text-muted-foreground">
              {t("review.noEventsAtAll")}{" "}
              <Link href="/admin/options" className={LINK}>
                {t("editor.optionsLink")}
              </Link>
            </p>
          ) : choices.length === 0 ? (
            <p className="text-small text-muted-foreground">{t("review.allUse")}</p>
          ) : (
            <AssignEventsForm templateId={template.id} events={choices} />
          )}
        </section>
      </>
    );
  } else if (artwork && editable) {
    const submission = template.submission;
    main = (
      <>
        <section className={PANEL} aria-labelledby="artwork-title">
          <h2 id="artwork-title" className="font-display text-h3 font-extrabold">
            {t("review.artwork.title")}
          </h2>
          <p className="text-small">{t("review.artwork.body")}</p>
          {submission?.width && submission.height ? (
            <p className="flex flex-wrap gap-x-2 text-small text-muted-foreground">
              <span>
                {t("review.artwork.received", {
                  date: format.dateTime(submission.createdAt, "eventCardDate"),
                })}
              </span>
              <span aria-hidden>·</span>
              <bdi dir="ltr">
                {tArtwork("file.dimensions", {
                  width: String(submission.width),
                  height: String(submission.height),
                })}
              </bdi>
              <span aria-hidden>·</span>
              <bdi dir="ltr">{(submission.format ?? "").toUpperCase()}</bdi>
            </p>
          ) : null}
          {submission?.check?.warnings.length ? (
            <p className="flex items-start gap-2 text-small">
              <TriangleAlertIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-warning" />
              <span>
                {tArtwork("file.noBleed")} {tArtwork("admin.noBleedNext")}
              </span>
            </p>
          ) : submission ? (
            <p className="flex items-center gap-1.5 text-small text-muted-foreground">
              <CircleCheckIcon aria-hidden className="size-4 text-success" />
              {tArtwork("admin.checksPassed")}
            </p>
          ) : null}
          {submission?.status === "in_progress" ? (
            <Link
              href={{ pathname: "/admin/templates", hash: `request-${submission.id}` }}
              className={LINK}
            >
              {t("review.artwork.request")}
            </Link>
          ) : null}
        </section>
        <ChangesNote template={template} locale={locale} />
        <section className={PANEL}>
          <SendForReview setup={sendChoices(template, events, locale, t("review.reasonPending"))} />
        </section>
      </>
    );
  }

  return (
    <div className="flex flex-col gap-gutter">
      {header(editable ? t("editor.editTitle", { name: template.name }) : template.name)}
      <Outcome done={done} />
      <div className="grid min-w-0 items-start gap-gutter lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-gutter">{main}</div>
        <div className="min-w-0 lg:sticky lg:top-4">{previewPanel}</div>
      </div>
    </div>
  );
}

/** The shared standard card: the live card first; editing is a deliberate step. */
export async function StandardTemplateView({
  template,
  standard,
  locale,
  done,
}: {
  template: AdminTemplate;
  standard: NonNullable<Awaited<ReturnType<typeof getStandardTemplate>>>;
  locale: Locale;
  done: string | undefined;
}) {
  const t = await getTranslations("cardTemplates");
  const samples = await previewSamples({ organizer: undefined, locale });
  const format = getAppFormatter({ locale });
  const editor = (
    <TemplateEditor
      id={template.id}
      kind="standard"
      organizerId={null}
      organizer={null}
      name={template.name}
      initial={
        standard.edited ?? { ...DEFAULT_CARD_DESIGN, kind: "standard", showAgencyLogo: true }
      }
      samples={samples}
      standard={{ upcomingEvents: standard.upcomingEvents, before: standard.live }}
    />
  );
  return (
    <div className="flex flex-col gap-gutter">
      <TemplateHeader
        template={template}
        title={t("standard.title")}
        actions={standard.edited ? <RestoreStandardButton templateId={template.id} /> : null}
      />
      <p className="text-small text-muted-foreground">
        {t("standard.hint")} {t("standard.upcoming", { count: standard.upcomingEvents })}{" "}
        {standard.edited
          ? t("standard.edited", { date: format.dateTime(standard.updatedAt, "eventCardDate") })
          : t("standard.original")}
      </p>
      <Outcome done={done} />
      {standard.edited ? (
        editor
      ) : (
        <StandardGate
          editor={editor}
          live={
            <section className={PANEL}>
              <h2 className="font-display text-h3 font-extrabold">{t("preview")}</h2>
              <TemplatePreview template={standard.live} samples={samples} />
            </section>
          }
        />
      )}
    </div>
  );
}
