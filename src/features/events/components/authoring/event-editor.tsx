import {
  ArrowLeftIcon,
  ClockIcon,
  ExternalLinkIcon,
  InfoIcon,
  LayoutDashboardIcon,
  XCircleIcon,
} from "lucide-react";
import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";

import { StatusBadge } from "@/components/status-badge";
import { buttonVariants } from "@/components/ui/button-variants";
import { isCustomQuestion } from "@/features/registrations/lib/questions";
import { localizedName } from "@/features/taxonomy/lib/names";
import { listCities, listDomains, listEventTypes } from "@/features/taxonomy/queries";
import { LOCALES, type Locale } from "@/lib/config";
import { Link } from "@/lib/i18n/navigation";
import { cn } from "@/lib/utils";

import { saveEventDraftAction } from "../../actions";
import { eventCanonicalUrl } from "../../calendar-entry";
import {
  cancelEventAction,
  deleteDraftAction,
  duplicateEventAction,
  submitEventAction,
  withdrawSubmissionAction,
} from "../../lifecycle-actions";
import { buildEventDays } from "../../lib/days";
import { localParts } from "../../lib/local-time";
import { submissionIssues } from "../../lib/submission";
import { previewOf, type PreviewOrganizer as Organizer } from "../../preview";
import { getQuestionsForOwner, type getEventForOwner } from "../../queries";
import type { EditorStep } from "../../schemas";
import { EventDetail } from "../event-page/event-detail";
import { PublishSeededButton } from "../seeded/publish-seeded-button";
import { formatMapLocation } from "../../lib/map-location";
import { BasicsSection } from "./basics-step";
import { EditorAreaProvider } from "./editor-area";
import { editorHref, type EditorArea } from "./editor-paths";
import { EventActions } from "./event-actions";
import { MediaSection, SponsorsSection } from "./media-sponsors-steps";
import { EVENT_BADGE, eventStatusLabels } from "./own-event-list";
import { ProgrammeSection } from "./programme-step";
import { QuestionsSection } from "./questions-step";
import { RegistrationSection } from "./registration-step";
import { ScheduleSection, type DayValue } from "./schedule-step";
import { SharePanel } from "./share-panel";
import { StepNav } from "./step-nav";
import { StepPage } from "./step-page";
import { TranslationsSection } from "./translations-section";
import { ISSUE_STEP, issueLabels } from "./submission-issues";

type EditorEvent = NonNullable<Awaited<ReturnType<typeof getEventForOwner>>>;

const local = (date: Date | null, timezone: string) =>
  date ? localParts(date, timezone) : { date: "", time: "" };

/** Day entries as the schedule step edits them: empty hours where they are the defaults. */
function dayValues(event: EditorEvent): DayValue[] {
  const built = buildEventDays(event.startsAt, event.endsAt, event.timezone, []);
  const defaults = new Map(built.ok ? built.days.map((day) => [day.dayDate, day]) : []);
  return event.days.map((day) => {
    const fallback = defaults.get(day.dayDate);
    const isDefault =
      fallback && +fallback.startsAt === +day.startsAt && +fallback.endsAt === +day.endsAt;
    return {
      date: day.dayDate,
      label: day.label ?? "",
      start: isDefault ? "" : local(day.startsAt, event.timezone).time,
      end: isDefault ? "" : local(day.endsAt, event.timezone).time,
    };
  });
}

/**
 * The event editor: one step at a time (or the review). Drafts and rejected events
 * are edited with autosave; a published event's edits are saved on demand; anything
 * else (in review, cancelled, archived) is shown as its preview. In the admin console
 * (`area="admin"`) it edits an added event: the review shows the administrator's own
 * panels (source, main button) and publishes directly.
 */
export async function EventEditor({
  event,
  step,
  organizer,
  locale,
  now,
  area = "organizer",
  adminPanels,
}: {
  event: EditorEvent;
  step: EditorStep;
  organizer: Organizer;
  locale: Locale;
  now: Date;
  area?: EditorArea;
  adminPanels?: ReactNode;
}) {
  const t = await getTranslations("eventEditor");
  const tSeeded = await getTranslations("seededEvents");
  const tLanguages = await getTranslations("languageSwitcher");
  const [status, domains, types, cities] = await Promise.all([
    eventStatusLabels(),
    listDomains(),
    listEventTypes(),
    listCities(),
  ]);
  const languages: Record<Locale, string> = {
    fr: tLanguages("fr.name"),
    ar: tLanguages("ar.name"),
    en: tLanguages("en.name"),
  };
  const editable =
    event.status === "draft" || event.status === "rejected" || event.status === "published";
  const autosave = event.status !== "published";
  const shown: EditorStep = editable ? step : "review";
  const title =
    event.translations.find((entry) => entry.locale === event.contentLocale)?.title ??
    event.translations[0]?.title ??
    "";
  const option = (entry: Parameters<typeof localizedName>[0] & { id: string }) => ({
    id: entry.id,
    label: localizedName(entry, locale),
  });
  const translationOf = (code: Locale) => event.translations.find((entry) => entry.locale === code);
  const start = local(event.startsAt, event.timezone);
  const end = local(event.endsAt, event.timezone);
  const opens = local(event.registrationOpensAt, event.timezone);
  const closes = local(event.registrationClosesAt, event.timezone);

  const common = { eventId: event.id, action: saveEventDraftAction };
  const main = translationOf(event.contentLocale);
  const typeSlug = types.find((entry) => entry.id === event.eventTypeId)?.slug ?? null;

  let content;
  switch (shown) {
    case "basics":
      content = (
        <StepPage step="basics" eventId={event.id} autosave={autosave}>
          <BasicsSection
            {...common}
            languages={languages}
            domains={domains.map(option)}
            types={types.map(option)}
            initial={{
              contentLocale: event.contentLocale,
              domainId: event.domainId,
              eventTypeId: event.eventTypeId,
              text: {
                title: main?.title ?? "",
                summary: main?.summary ?? "",
                description: main?.description ?? "",
              },
            }}
          />
          <MediaSection
            {...common}
            initial={{ coverPublicId: event.coverPublicId, websiteUrl: event.websiteUrl ?? "" }}
          />
        </StepPage>
      );
      break;
    case "schedule":
      content = (
        <StepPage step="schedule" eventId={event.id} autosave={autosave}>
          <ScheduleSection
            {...common}
            cities={cities.map(option)}
            initial={{
              startDate: start.date,
              startTime: start.time,
              endDate: end.date,
              endTime: end.time,
              timezone: event.timezone,
              days: dayValues(event),
              isOnline: event.isOnline,
              cityId: event.cityId,
              venueName: event.venueName ?? "",
              venueAddress: event.venueAddress ?? "",
              mapLocation: formatMapLocation(event.latitude, event.longitude),
            }}
          />
        </StepPage>
      );
      break;
    case "registration": {
      const questions = await getQuestionsForOwner(event.id);
      content = (
        <StepPage step="registration" eventId={event.id} autosave={autosave}>
          <RegistrationSection
            {...common}
            initial={{
              opensDate: opens.date,
              opensTime: opens.time,
              closesDate: closes.date,
              closesTime: closes.time,
              entryType: event.entryType,
              priceText: event.priceText ?? "",
              capacity: event.capacity === null ? "" : String(event.capacity),
              showRegisteredCount: event.showRegisteredCount,
            }}
          />
          <QuestionsSection
            {...common}
            eventTypeSlug={typeSlug}
            contentLocale={event.contentLocale}
            otherLocales={LOCALES.filter(
              (code) => code !== event.contentLocale && translationOf(code),
            )}
            languages={languages}
            hasRegistrations={event.hasRegistrations}
            initial={{
              profileFields: questions.flatMap((question) =>
                question.kind === "profile" ? [question.profileField] : [],
              ),
              questions: questions.filter(isCustomQuestion),
            }}
          />
        </StepPage>
      );
      break;
    }
    case "details": {
      const programOf = (text: (typeof event.translations)[number] | undefined) =>
        (text?.program ?? []).map((item) => ({
          time: item.time,
          title: item.title,
          speaker: item.speaker ?? "",
          description: item.description ?? "",
        }));
      const others = LOCALES.filter((code) => code !== event.contentLocale);
      content = (
        <StepPage step="details" eventId={event.id} autosave={autosave}>
          <ProgrammeSection
            {...common}
            locale={event.contentLocale}
            initial={{ program: programOf(main), targetAudience: main?.targetAudience ?? "" }}
          />
          <SponsorsSection
            {...common}
            initial={{
              seekingSponsors: event.seekingSponsors,
              sponsorContactName: event.sponsorContactName ?? "",
              sponsorContactEmail: event.sponsorContactEmail ?? "",
            }}
          />
          <TranslationsSection
            {...common}
            locales={others}
            languages={languages}
            initial={Object.fromEntries(
              others.flatMap((code) => {
                const text = translationOf(code);
                return text
                  ? [
                      [
                        code,
                        {
                          title: text.title,
                          summary: text.summary ?? "",
                          description: text.description ?? "",
                          targetAudience: text.targetAudience ?? "",
                          program: programOf(text),
                        },
                      ],
                    ]
                  : [];
              }),
            )}
          />
        </StepPage>
      );
      break;
    }
    case "review": {
      const issues = submissionIssues(event, now).filter(
        (issue) => event.status !== "published" || issue !== "starts_in_past",
      );
      const labels = await issueLabels();
      const preview = previewOf(event, organizer, locale);
      content = (
        <>
          {editable ? <StepNav step="review" eventId={event.id} /> : null}
          {area === "admin" ? adminPanels : null}
          <section
            aria-labelledby="review-summary"
            className="flex flex-col gap-3 rounded-lg bg-card p-4 lg:p-6"
          >
            <h2 id="review-summary" className="font-display text-h3">
              {t("review.summary")}
            </h2>
            {editable && issues.length ? (
              <ul className="flex flex-col gap-1.5" aria-label={t("review.missing")}>
                {[...new Set(issues.map((issue) => labels[issue]))].map((label) => {
                  const issue = issues.find((entry) => labels[entry] === label) ?? "invalid_input";
                  return (
                    <li key={label}>
                      <Link
                        href={editorHref(area, event.id, ISSUE_STEP[issue])}
                        className="flex min-h-11 items-center gap-2 rounded-sm bg-muted px-3 text-small font-semibold underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                      >
                        <XCircleIcon aria-hidden className="size-4.5 shrink-0 text-destructive" />
                        {label}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            ) : editable ? (
              <p className="text-small font-semibold text-success">{t("review.complete")}</p>
            ) : null}
            {editable ? (
              <Link
                href={editorHref(area, event.id, "details")}
                className={cn(buttonVariants({ variant: "secondary" }), "lg:self-start")}
              >
                <ArrowLeftIcon aria-hidden className="rtl:-scale-x-100" />
                {t("previous")}
              </Link>
            ) : null}
            {area === "admin" ? (
              event.status === "draft" ? (
                <PublishSeededButton
                  eventId={event.id}
                  complete={issues.length === 0}
                  labels={{
                    button: tSeeded("publish.button"),
                    pending: tSeeded("publish.pending"),
                    note: tSeeded("publish.note"),
                    blocked: tSeeded("publish.blocked"),
                    unreachable: t("unreachable"),
                  }}
                />
              ) : null
            ) : (
              <EventActions
                eventId={event.id}
                status={event.status}
                complete={issues.length === 0}
                actions={{
                  submit: submitEventAction,
                  withdraw: withdrawSubmissionAction,
                  cancel: cancelEventAction,
                  duplicate: duplicateEventAction,
                  deleteDraft: deleteDraftAction,
                }}
              />
            )}
          </section>
          {preview ? (
            <section aria-label={t("review.preview")} className="flex flex-col gap-2">
              <p className="text-small font-semibold text-muted-foreground">
                {t("review.previewNote")}
              </p>
              <div
                inert
                className="rounded-lg outline-2 outline-offset-4 outline-border outline-dashed"
              >
                <EventDetail event={preview} locale={locale} now={now} preview />
              </div>
            </section>
          ) : null}
        </>
      );
      break;
    }
    default: {
      const unknown: never = shown;
      throw new Error(`Unknown step ${String(unknown)}`);
    }
  }

  const banner =
    event.status === "rejected" ? (
      <div
        role="status"
        className="flex gap-3 rounded-md bg-destructive p-4 text-destructive-foreground"
      >
        <XCircleIcon aria-hidden className="size-5 shrink-0" />
        <div className="text-small">
          <p className="font-bold">{t("banner.rejected")}</p>
          {event.moderationReason ? (
            <p className="whitespace-pre-line">{event.moderationReason}</p>
          ) : null}
        </div>
      </div>
    ) : event.status === "submitted" ? (
      <p role="status" className="flex gap-3 rounded-md bg-brand-peach p-4 text-small font-medium">
        <ClockIcon aria-hidden className="size-5 shrink-0" />
        {t("banner.submitted")}
      </p>
    ) : event.status === "published" ? (
      <div
        role="status"
        className="flex flex-col gap-1 rounded-md bg-brand-sky p-4 text-small font-medium"
      >
        <p className="flex gap-3">
          <InfoIcon aria-hidden className="size-5 shrink-0" />
          {t("banner.published")}
        </p>
        <Link
          href={{ pathname: "/events/[slug]", params: { slug: event.slug } }}
          className="inline-flex min-h-11 items-center gap-1 self-start font-semibold underline underline-offset-4"
        >
          {t("banner.publicPage")}
          <ExternalLinkIcon aria-hidden className="size-4 rtl:-scale-x-100" />
        </Link>
      </div>
    ) : event.status === "cancelled" || event.status === "archived" ? (
      <div role="status" className="flex gap-3 rounded-md bg-muted p-4 text-small font-medium">
        <InfoIcon aria-hidden className="size-5 shrink-0" />
        <div>
          <p>{event.status === "cancelled" ? t("banner.cancelled") : t("banner.archived")}</p>
          {/* An administrator's reason (unpublication or cancellation by the team). */}
          {event.moderationReason ? (
            <p className="whitespace-pre-line" dir="auto">
              {t("banner.reason", { reason: `\u2068${event.moderationReason}\u2069` })}
            </p>
          ) : null}
        </div>
      </div>
    ) : (
      <p className="flex gap-3 rounded-md bg-brand-peach p-4 text-small font-medium">
        <InfoIcon aria-hidden className="size-5 shrink-0" />
        {area === "admin" ? tSeeded("editor.draftBanner") : t("banner.draft")}
      </p>
    );

  // The review shows the public page, whose title is the page's heading.
  const Heading = shown === "review" ? "p" : "h1";
  // Wide screens (design): the step beside a column with the banner and the share panel;
  // the review keeps one column for the full-width public page.
  const split = shown !== "review";
  return (
    <EditorAreaProvider area={area}>
      <div
        className={cn(
          "flex flex-col gap-3 lg:max-w-3xl",
          split &&
            "xl:grid xl:max-w-none xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] xl:items-start",
        )}
      >
        <Link
          href={area === "admin" ? "/admin/events" : "/organizer/events"}
          className={cn(buttonVariants({ variant: "icon" }), "bg-card lg:hidden")}
          aria-label={area === "admin" ? tSeeded("editor.backToList") : t("backToList")}
        >
          <ArrowLeftIcon aria-hidden className="rtl:-scale-x-100" />
        </Link>
        <div
          className={cn(
            "contents",
            split && "xl:col-span-2 xl:flex xl:items-end xl:justify-between xl:gap-4",
          )}
        >
          <div className="flex min-w-0 flex-col items-start gap-1.5">
            <StatusBadge status={EVENT_BADGE[event.status]} label={status[event.status]} />
            <Heading className="font-display text-h1 wrap-break-word">{title}</Heading>
          </div>
          {area === "organizer" ? (
            <Link
              href={{ pathname: "/organizer/events/[id]/overview", params: { id: event.id } }}
              className={cn(buttonVariants({ variant: "ghost" }), "self-start bg-card xl:self-end")}
            >
              <LayoutDashboardIcon aria-hidden />
              {t("overview")}
            </Link>
          ) : null}
        </div>
        <div
          className={cn(
            "contents",
            split && "xl:col-start-2 xl:row-start-2 xl:flex xl:flex-col xl:gap-3",
          )}
        >
          {banner}
          {event.status === "published" ? (
            <SharePanel
              title={title}
              canonicalUrl={eventCanonicalUrl(event.slug, locale)}
              slug={event.slug}
            />
          ) : null}
        </div>
        <div
          className={cn(
            "contents",
            split && "xl:col-start-1 xl:row-start-2 xl:flex xl:min-w-0 xl:flex-col xl:gap-3",
          )}
        >
          {content}
        </div>
      </div>
    </EditorAreaProvider>
  );
}
