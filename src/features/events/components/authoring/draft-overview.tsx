import { CheckCircle2Icon, CircleIcon, PencilIcon, XCircleIcon } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { StatusBadge } from "@/components/status-badge";
import { buttonVariants } from "@/components/ui/button-variants";
import { Link } from "@/lib/i18n/navigation";
import { cn } from "@/lib/utils";

import {
  cancelEventAction,
  deleteDraftAction,
  duplicateEventAction,
  submitEventAction,
  withdrawSubmissionAction,
} from "../../lifecycle-actions";
import { submissionIssues, type SubmissionIssue } from "../../lib/submission";
import type { getEventForOwner } from "../../queries";
import { EDITOR_STEPS, type EditorStep } from "../../schemas";
import { EditorMessagesProvider } from "./editor-messages-provider";
import { EventActions } from "./event-actions";
import { EVENT_BADGE, eventStatusLabels } from "./own-event-list";
import { ISSUE_STEP, issueLabels } from "./submission-issues";

type DraftEvent = NonNullable<Awaited<ReturnType<typeof getEventForOwner>>>;

/** Steps an event cannot be sent without; the others can stay empty. */
const REQUIRED_STEPS: ReadonlySet<EditorStep> = new Set(["basics", "schedule", "registration"]);

/**
 * An event's overview before publication (draft, in review, to correct): no numbers yet,
 * only what is left to fill in, step by step, and the button that sends it for review.
 */
export async function DraftOverview({
  event,
  now,
  offer,
}: {
  event: DraftEvent;
  now: Date;
  /** The paid option offered while the event is prepared (`OptionOffer`). */
  offer?: React.ReactNode;
}) {
  const t = await getTranslations("eventOverview.draft");
  const te = await getTranslations("eventEditor");
  const [labels, statuses] = await Promise.all([issueLabels(), eventStatusLabels()]);
  const issues = submissionIssues(event, now);
  const byStep = new Map<EditorStep, string[]>();
  for (const issue of issues) {
    const step = ISSUE_STEP[issue];
    const label = labels[issue as SubmissionIssue];
    byStep.set(step, [...new Set([...(byStep.get(step) ?? []), label])]);
  }
  const title =
    event.translations.find((text) => text.locale === event.contentLocale)?.title ??
    event.translations[0]?.title ??
    "";
  const editable = event.status === "draft" || event.status === "rejected";
  const steps = EDITOR_STEPS.filter((step) => step !== "review");
  const stepLabels: Record<EditorStep, string> = {
    basics: te("steps.basics"),
    schedule: te("steps.schedule"),
    registration: te("steps.registration"),
    details: te("steps.details"),
    review: te("steps.review"),
  };
  const done = steps.filter((step) => REQUIRED_STEPS.has(step) && !byStep.has(step)).length;

  return (
    <EditorMessagesProvider>
      <div className="flex flex-col gap-4 lg:max-w-3xl">
        <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
          <div className="flex min-w-0 flex-col items-start gap-1.5">
            <StatusBadge status={EVENT_BADGE[event.status]} label={statuses[event.status]} />
            <h1 className="line-clamp-2 font-display text-h1 wrap-break-word" dir="auto">
              {title}
            </h1>
          </div>
          {editable ? (
            <Link
              href={{ pathname: "/organizer/events/[id]", params: { id: event.id } }}
              className={cn(buttonVariants({ variant: "secondary" }), "shrink-0 self-start")}
            >
              <PencilIcon aria-hidden />
              {t("edit")}
            </Link>
          ) : null}
        </div>
        <div className="rounded-md bg-brand-peach p-4 text-small font-medium">
          <p>
            {event.status === "submitted"
              ? te("banner.submitted")
              : event.status === "rejected"
                ? te("banner.rejected")
                : t("intro")}
          </p>
          {event.status === "rejected" && event.moderationReason ? (
            <p className="mt-1 whitespace-pre-line" dir="auto">
              {te("banner.reason", { reason: `⁨${event.moderationReason}⁩` })}
            </p>
          ) : null}
        </div>
        <section
          aria-labelledby="checklist"
          className="flex flex-col gap-3 rounded-lg bg-card p-4 lg:p-5"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="checklist" className="font-display text-h2">
              {t("checklist")}
            </h2>
            <p className="text-small font-semibold text-muted-foreground">
              {t("progress", { done: String(done), total: String(REQUIRED_STEPS.size) })}
            </p>
          </div>
          <ol className="flex flex-col">
            {steps.map((step) => {
              const missing = byStep.get(step);
              const required = REQUIRED_STEPS.has(step);
              const state = missing ? "missing" : required ? "done" : "optional";
              const Icon =
                state === "missing"
                  ? XCircleIcon
                  : state === "done"
                    ? CheckCircle2Icon
                    : CircleIcon;
              return (
                <li key={step} className="border-border not-first:border-t">
                  <Link
                    href={{
                      pathname: "/organizer/events/[id]",
                      params: { id: event.id },
                      query: { step },
                    }}
                    data-state={state}
                    className="flex min-h-14 items-center gap-3 rounded-sm px-1 py-2 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                  >
                    <Icon
                      aria-hidden
                      className={cn(
                        "size-5 shrink-0",
                        state === "missing" && "text-destructive",
                        state === "done" && "text-success",
                        state === "optional" && "text-muted-foreground",
                      )}
                    />
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="font-bold">{stepLabels[step]}</span>
                      <span className="text-small text-muted-foreground">
                        {missing
                          ? missing.join(" · ")
                          : state === "done"
                            ? t("state.done")
                            : t("state.optional")}
                      </span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ol>
          {editable && issues.length === 0 ? (
            <p className="flex items-center gap-2 text-small font-semibold text-success">
              <CheckCircle2Icon aria-hidden className="size-4.5" />
              {t("ready")}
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
        </section>
        {offer}
      </div>
    </EditorMessagesProvider>
  );
}
