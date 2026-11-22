import "server-only";

import { createTranslator } from "next-intl";

import type { Transaction } from "@/db";

import { PUSH, type Locale } from "../config";
import { loadMessages } from "../i18n/messages";
import { routing } from "../i18n/routing";
import { enqueueNotifications } from "./enqueue";
import { eventTag } from "./policy";

type DecisionNotice = {
  userId: string;
  locale: Locale;
  key: string;
  now?: Date;
} & (
  | { kind: "organizerApproved" | "organizerRejected"; organizerId: string }
  | { kind: "claimRejected"; eventId: string; eventSlug: string; title: string }
  | {
      kind:
        | "eventPublished"
        | "eventReturned"
        | "claimApproved"
        | "optionQuote"
        | "optionActivated"
        | "cardReview"
        | "cardApproved";
      eventId: string;
      title: string;
    }
);

async function details(input: DecisionNotice) {
  const locale = input.locale;
  const t = createTranslator({
    locale,
    messages: await loadMessages(locale),
    namespace: "push.decisions",
  });
  switch (input.kind) {
    case "organizerApproved":
      return {
        title: t("organizerApproved.title"),
        body: t("organizerApproved.body"),
        path: `/organizer`,
      };
    case "organizerRejected":
      return {
        title: t("organizerRejected.title"),
        body: t("organizerRejected.body"),
        path: `${routing.pathnames["/profile/organizer"][input.locale]}`,
      };
    case "claimRejected":
      return {
        title: t("claimRejected.title"),
        body: t("claimRejected.body", { title: input.title }),
        path: `${routing.pathnames["/claim"][input.locale]}?event=${encodeURIComponent(input.eventSlug)}`,
      };
    case "eventPublished":
      return {
        title: t("eventPublished.title"),
        body: t("eventPublished.body", { title: input.title }),
        path: `/organizer/events/${input.eventId}`,
      };
    case "eventReturned":
      return {
        title: t("eventReturned.title"),
        body: t("eventReturned.body", { title: input.title }),
        path: `/organizer/events/${input.eventId}`,
      };
    case "claimApproved":
      return {
        title: t("claimApproved.title"),
        body: t("claimApproved.body", { title: input.title }),
        path: `/organizer/events/${input.eventId}`,
      };
    case "optionQuote":
      return {
        title: t("optionQuote.title"),
        body: t("optionQuote.body", { title: input.title }),
        path: `/organizer/events/${input.eventId}/options`,
      };
    case "optionActivated":
      return {
        title: t("optionActivated.title"),
        body: t("optionActivated.body", { title: input.title }),
        path: `/organizer/events/${input.eventId}/options`,
      };
    case "cardReview":
      return {
        title: t("cardReview.title"),
        body: t("cardReview.body", { title: input.title }),
        path: `/organizer/events/${input.eventId}/card-template`,
      };
    case "cardApproved":
      return {
        title: t("cardApproved.title"),
        body: t("cardApproved.body", { title: input.title }),
        path: `/organizer/events/${input.eventId}/card-template`,
      };
  }
}

/** The decision and the matching in-app and push outbox rows commit together. */
export async function enqueueDecisionNotice(tx: Transaction, input: DecisionNotice) {
  const { kind, locale, key, userId, now = new Date() } = input;
  const { title, body, path } = await details(input);
  const isAction =
    kind === "optionQuote" ||
    kind === "optionActivated" ||
    kind === "cardReview" ||
    kind === "cardApproved";
  return enqueueNotifications(tx, [
    {
      userId,
      category: isAction ? "org_actions" : "org_account_events",
      title,
      body,
      url: `/${locale}${path}`,
      tag: "eventId" in input ? eventTag(input.eventId) : `organizer-${input.organizerId}`,
      dedupeKey: key,
      expiresAt: new Date(now.getTime() + PUSH.ttlSeconds * 1000),
    },
  ]);
}
