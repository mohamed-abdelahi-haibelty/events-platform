import type { Locale } from "@/lib/config";
import type { EventValidation } from "../schemas";
import { validateEvent, type EventIssue } from "./validate-event";

export type SubmissionCandidate = Omit<EventValidation, "translations"> & {
  contentLocale: Locale;
  translations: {
    locale: Locale;
    title: string;
    summary: string | null;
    description: string | null;
  }[];
  domainId: string | null;
  eventTypeId: string | null;
  cityId: string | null;
  venueName: string | null;
  isOnline: boolean;
  seekingSponsors: boolean;
  sponsorContactName: string | null;
  sponsorContactEmail: string | null;
};

export const REQUIRED_ISSUES = [
  "missing_title",
  "missing_summary",
  "missing_description",
  "missing_domain",
  "missing_type",
  "missing_city",
  "missing_venue",
  "missing_sponsor_contact",
  "starts_in_past",
] as const;
export type SubmissionIssue = (typeof REQUIRED_ISSUES)[number] | EventIssue;

const blank = (value: string | null | undefined) => !value?.trim();

/**
 * Why an event cannot be submitted for review yet (empty when it can). Drafts may be
 * incomplete; a submission (and any edit of a published event) may not. The content
 * language carries the complete text; other languages are optional translations.
 */
export function submissionIssues(event: SubmissionCandidate, now: Date): SubmissionIssue[] {
  const main = event.translations.find((entry) => entry.locale === event.contentLocale);
  const missing: Record<(typeof REQUIRED_ISSUES)[number], boolean> = {
    missing_title: blank(main?.title),
    missing_summary: blank(main?.summary),
    missing_description: blank(main?.description),
    missing_domain: event.domainId === null,
    missing_type: event.eventTypeId === null,
    missing_city: event.cityId === null,
    missing_venue: !event.isOnline && blank(event.venueName),
    missing_sponsor_contact:
      event.seekingSponsors &&
      (blank(event.sponsorContactName) || blank(event.sponsorContactEmail)),
    starts_in_past: event.startsAt <= now,
  };
  return [...REQUIRED_ISSUES.filter((issue) => missing[issue]), ...validateEvent(event)];
}
