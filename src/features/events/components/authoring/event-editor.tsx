import {
  ArrowLeftIcon,
  ArrowRightIcon,
  CircleAlertIcon,
  CircleCheckIcon,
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
import { Link, type Href } from "@/lib/i18n/navigation";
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
import { FILL_STEPS, type FillStep, type MissingByStep } from "../../lib/editor-steps";
import { localParts } from "../../lib/local-time";
import { missingFields, submissionIssues } from "../../lib/submission";
import { previewOf, type PreviewOrganizer as Organizer } from "../../preview";
import { getQuestionsForOwner, type getEventForOwner } from "../../queries";
import type { EditorStep } from "../../schemas";
import { AdminEventFrame } from "@/components/admin/event-frame";
import { EventDetail } from "../event-page/event-detail";
import { PublishSeededButton } from "../seeded/publish-seeded-button";
import { formatMapLocation } from "../../lib/map-location";
import { BasicsSection } from "./basics-step";
import { EditorAreaProvider } from "./editor-area";
import { editorHref, type EditorArea } from "./editor-paths";
import { EventActions } from "./event-actions";
import { EventDesk } from "./event-desk";
import { sectionId } from "./section-id";
import { ListingContents } from "./listing-contents";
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
 * (`area="admin"`) it edits an added event, all on one page (`EventDesk`): corrections
 * rarely follow the steps, and one bar saves everything.
 */
export async function EventEditor({
  event,
  step,
  organizer,
  locale,
  now,
  area = "organizer",
  adminMeta,
  adminCards,
  adminRail,
  next = null,
}: {
  event: EditorEvent;
  step: EditorStep;
  organizer: Organizer;
  locale: Locale;
  now: Date;
  area?: EditorArea;
  /** Facts for the team under the title (claim, registrations, who added it). */
  adminMeta?: ReactNode;
  /** The team's own cards (source, main button), saved with the listing. */
  adminCards?: ReactNode;
  /** The team's side column (taking the listing down, history). */
  adminRail?: ReactNode;
  /** The team's next event to look at. */
  next?: { href: Href; label: string } | null;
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
  // "français", "الفرنسية": a name inside a sentence of the page's language.
  const inPage = new Intl.DisplayNames([locale], { type: "language" });
  const languageNames: Record<Locale, string> = {
    fr: inPage.of("fr") ?? languages.fr,
    ar: inPage.of("ar") ?? languages.ar,
    en: inPage.of("en") ?? languages.en,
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
          {area === "admin" ? tSeeded("editor.publishedBanner") : t("banner.published")}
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

  const aside = (
    <>
      {banner}
      {event.status === "published" ? (
        <SharePanel
          title={title}
          canonicalUrl={eventCanonicalUrl(event.slug, locale)}
          slug={event.slug}
        />
      ) : null}
    </>
  );

  // What is still missing, per step: the progress ticks a step only when nothing is.
  const issues = editable
    ? submissionIssues(event, now).filter(
        (issue) => event.status !== "published" || issue !== "starts_in_past",
      )
    : [];
  const labels = await issueLabels();
  const missingLabels = [...new Set(issues.map((issue) => labels[issue]))].map((label) => ({
    label,
    step: ISSUE_STEP[issues.find((entry) => labels[entry] === label) ?? "invalid_input"],
  }));
  const missing: MissingByStep = {};
  for (const { step: at } of missingLabels)
    if (at !== "review") missing[at] = (missing[at] ?? 0) + 1;
  // A first draft measures how far its organizer is; any other listing, how complete it is.
  const whole = area === "admin" || event.status !== "draft";
  const marked = whole ? missingFields(issues, event.contentLocale) : [];
  const stepProps = { eventId: event.id, autosave, missing, whole, missingFields: marked, aside };

  // What each step asks for: one at a time in an organizer's editor, all together on the
  // team's page.
  const sections: Record<FillStep, () => Promise<ReactNode>> = {
    basics: async () => {
      return (
        <>
          <BasicsSection
            {...common}
            languages={languages}
            languageNames={languageNames}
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
        </>
      );
    },
    schedule: async () => {
      return (
        <>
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
        </>
      );
    },
    registration: async () => {
      const questions = await getQuestionsForOwner(event.id);
      return (
        <>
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
        </>
      );
    },
    details: async () => {
      const programOf = (text: (typeof event.translations)[number] | undefined) =>
        (text?.program ?? []).map((item) => ({
          time: item.time,
          title: item.title,
          speaker: item.speaker ?? "",
          description: item.description ?? "",
        }));
      const others = LOCALES.filter((code) => code !== event.contentLocale);
      return (
        <>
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
        </>
      );
    },
  };

  const preview =
    shown === "review" || area === "admin" ? previewOf(event, organizer, locale) : null;

  if (area === "admin") {
    const complete = issues.length === 0;
    const fill = editable
      ? await Promise.all(
          FILL_STEPS.map(async (entry) => ({ step: entry, node: await sections[entry]() })),
        )
      : [];
    return (
      <EditorAreaProvider area="admin">
        <EventDesk initialStep={step} editable={editable} missingFields={marked}>
          <AdminEventFrame
            back={{ href: "/admin/events", label: tSeeded("editor.backToList") }}
            next={next}
            badge={<StatusBadge status={EVENT_BADGE[event.status]} label={status[event.status]} />}
            title={title}
            facts={adminMeta}
            lead={
              <>
                {banner}
                {editable ? (
                  <ListingContents missing={missing} missingLabels={missingLabels} />
                ) : null}
                {event.status === "draft" ? (
                  <section className="rounded-lg bg-card p-4">
                    <PublishSeededButton
                      eventId={event.id}
                      complete={complete}
                      labels={{
                        button: tSeeded("publish.button"),
                        pending: tSeeded("publish.pending"),
                        note: tSeeded("publish.note"),
                        blocked: tSeeded("publish.blocked"),
                        unreachable: t("unreachable"),
                      }}
                    />
                  </section>
                ) : null}
              </>
            }
            rail={adminRail}
          >
            {fill.map(({ step: entry, node }) => (
              <div
                key={entry}
                id={sectionId(entry)}
                className="flex scroll-mt-4 flex-col gap-3 empty:hidden"
              >
                {node}
              </div>
            ))}
            <div id={sectionId("team")} className="flex scroll-mt-4 flex-col gap-3">
              {adminCards}
            </div>
            {preview ? (
              <section
                id={sectionId("preview")}
                aria-label={t("review.preview")}
                className="flex scroll-mt-4 flex-col gap-2"
              >
                <p className="text-small font-semibold text-muted-foreground">
                  {event.status === "published" ? t("review.previewLive") : t("review.previewNote")}
                </p>
                <div
                  inert
                  className="rounded-lg outline-2 outline-offset-4 outline-border outline-dashed"
                >
                  <EventDetail event={preview} locale={locale} now={now} preview stacked />
                </div>
              </section>
            ) : null}
          </AdminEventFrame>
        </EventDesk>
      </EditorAreaProvider>
    );
  }

  let content;
  if (shown !== "review") {
    content = (
      <StepPage step={shown} {...stepProps}>
        {await sections[shown]()}
      </StepPage>
    );
  } else {
    const first = missingLabels[0];
    content = (
      // Wide screens: the summary beside the steps and the banner, then the public page
      // at full width, as visitors will see it.
      <div className="flex flex-col gap-3 xl:grid xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] xl:items-start">
        <div className="flex flex-col gap-3 xl:col-start-2 xl:row-start-1">
          {aside}
          {editable ? (
            <div className="xl:order-first">
              <StepNav step="review" eventId={event.id} missing={missing} whole={whole} />
            </div>
          ) : null}
        </div>
        <div className="flex min-w-0 flex-col gap-3 xl:col-start-1 xl:row-start-1">
          <section
            aria-labelledby="review-summary"
            className="flex flex-col gap-4 rounded-lg bg-card p-4 lg:p-6"
          >
            <div className="flex flex-col gap-1">
              <h2 id="review-summary" className="font-display text-h3">
                {t("review.summary")}
              </h2>
              {editable && first ? (
                <p className="text-small text-muted-foreground">
                  {event.status === "published"
                    ? t("review.missingLive", { count: missingLabels.length })
                    : t("review.missingCount", { count: missingLabels.length })}
                </p>
              ) : null}
            </div>
            {editable && first ? (
              <>
                <ul className="flex flex-col gap-1.5" aria-label={t("review.missing")}>
                  {missingLabels.map(({ label, step: at }) => (
                    <li key={label}>
                      <Link
                        href={editorHref(area, event.id, at)}
                        className="group flex min-h-11 items-center gap-2.5 rounded-sm bg-muted px-3 text-small font-semibold transition-colors hover:bg-brand-peach/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                      >
                        <CircleAlertIcon aria-hidden className="size-4.5 shrink-0 text-warning" />
                        <span className="min-w-0 flex-1">{label}</span>
                        <ArrowRightIcon
                          aria-hidden
                          className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 rtl:-scale-x-100 rtl:group-hover:-translate-x-0.5"
                        />
                      </Link>
                    </li>
                  ))}
                </ul>
                <Link
                  href={editorHref(area, event.id, first.step)}
                  className={cn(buttonVariants(), "w-full lg:w-auto lg:self-start")}
                >
                  {t("review.completeNext")}
                  <ArrowRightIcon aria-hidden className="rtl:-scale-x-100" />
                </Link>
              </>
            ) : editable ? (
              <p className="flex items-center gap-2 text-small font-semibold text-success">
                <CircleCheckIcon aria-hidden className="size-4.5 shrink-0" />
                {t("review.complete")}
              </p>
            ) : null}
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
            {editable ? (
              <Link
                href={editorHref(area, event.id, "details")}
                className={cn(buttonVariants({ variant: "secondary" }), "lg:self-start")}
              >
                <ArrowLeftIcon aria-hidden className="rtl:-scale-x-100" />
                {t("previous")}
              </Link>
            ) : null}
          </section>
        </div>
        {preview ? (
          <section
            aria-label={t("review.preview")}
            className="flex flex-col gap-2 xl:col-span-2 xl:mt-3"
          >
            <p className="text-small font-semibold text-muted-foreground">
              {event.status === "published"
                ? t("review.previewLive")
                : event.status === "cancelled" || event.status === "archived"
                  ? t("review.preview")
                  : t("review.previewNote")}
            </p>
            <div
              inert
              className="rounded-lg outline-2 outline-offset-4 outline-border outline-dashed"
            >
              <EventDetail event={preview} locale={locale} now={now} preview />
            </div>
          </section>
        ) : null}
      </div>
    );
  }

  // The review shows the public page, whose title is the page's heading.
  const Heading = shown === "review" ? "p" : "h1";
  return (
    <EditorAreaProvider area={area}>
      <div className="flex flex-col gap-3 lg:max-w-3xl xl:max-w-none">
        <Link
          href="/organizer/events"
          className={cn(buttonVariants({ variant: "icon" }), "bg-card lg:hidden")}
          aria-label={t("backToList")}
        >
          <ArrowLeftIcon aria-hidden className="rtl:-scale-x-100" />
        </Link>
        <div className="flex flex-col gap-3 xl:flex-row xl:items-end xl:justify-between xl:gap-4">
          <div className="flex min-w-0 flex-col items-start gap-1.5">
            <StatusBadge status={EVENT_BADGE[event.status]} label={status[event.status]} />
            <Heading className="font-display text-h1 text-balance wrap-break-word">{title}</Heading>
          </div>
          <Link
            href={{ pathname: "/organizer/events/[id]/overview", params: { id: event.id } }}
            className={cn(buttonVariants({ variant: "ghost" }), "shrink-0 self-start bg-card")}
          >
            <LayoutDashboardIcon aria-hidden />
            {t("overview")}
          </Link>
        </div>
        {content}
      </div>
    </EditorAreaProvider>
  );
}
