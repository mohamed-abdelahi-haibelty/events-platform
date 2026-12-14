import { render, toPlainText } from "@react-email/render";
import { createTranslator } from "next-intl";
import type { z } from "zod";

import { AGENCY_NAME, type Locale } from "../../config";
import { publicEnv } from "../../env";
import { formats } from "../../i18n/formats";
import { loadMessages } from "../../i18n/messages";
import type { EmailTemplate } from "./define";
import { absoluteUrl } from "./links";
import { cardArtworkSubmittedTemplate } from "./card-artwork-submitted";
import { cardTemplateApproved, cardTemplateReadyForReview } from "./card-template-review";
import { adminDailySummaryTemplate } from "./admin-daily-summary";
import { usageReportTemplate } from "./usage-report";
import { accountSuspendedTemplate } from "./account-suspended";
import { claimApprovedTemplate } from "./claim-approved";
import { claimReceivedTemplate } from "./claim-received";
import { claimRejectedTemplate } from "./claim-rejected";
import { eventCancelledTemplate } from "./event-cancelled";
import { eventPublishedTemplate } from "./event-published";
import { eventReturnedTemplate } from "./event-returned";
import { optionActivatedTemplate } from "./option-activated";
import { optionReminderTemplate } from "./option-reminder";
import { optionRequestedTemplate } from "./option-requested";
import { organizerApplicationReceivedTemplate } from "./organizer-application-received";
import { organizerApprovedTemplate } from "./organizer-approved";
import { organizerRejectedTemplate } from "./organizer-rejected";
import { registrationCancelledTemplate } from "./registration-cancelled";
import { registrationCardUpdatedTemplate } from "./registration-card-updated";
import { registrationCardTemplate } from "./registration-card";
import { reminderTemplate } from "./reminder";
import { reportReadyTemplate } from "./report-ready";
import { scanAgentInvitedTemplate } from "./scan-agent-invited";
import { sponsorInquiryReceivedTemplate } from "./sponsor-inquiry-received";
import { sponsorInquiryTemplate } from "./sponsor-inquiry";
import { supportRequestReceivedTemplate, supportRequestUpdatedTemplate } from "./support-request";
import { verificationCodeTemplate } from "./verification-code";
import {
  accountDeletedTemplate,
  dataRequestClosedTemplate,
  dataRequestReceivedTemplate,
  registrantDataCorrectedTemplate,
} from "./data-request";

export { absoluteUrl };

/** Every email the product sends. A feature adds its template here. */
export const EMAIL_TEMPLATES = {
  "verification-code": verificationCodeTemplate,
  "organizer-application-received": organizerApplicationReceivedTemplate,
  "organizer-approved": organizerApprovedTemplate,
  "organizer-rejected": organizerRejectedTemplate,
  "event-published": eventPublishedTemplate,
  "event-returned": eventReturnedTemplate,
  "claim-received": claimReceivedTemplate,
  "claim-approved": claimApprovedTemplate,
  "claim-rejected": claimRejectedTemplate,
  "admin-daily-summary": adminDailySummaryTemplate,
  "usage-report": usageReportTemplate,
  "account-suspended": accountSuspendedTemplate,
  "registration-card": registrationCardTemplate,
  "registration-card-updated": registrationCardUpdatedTemplate,
  "card-template-ready-for-review": cardTemplateReadyForReview,
  "card-template-approved": cardTemplateApproved,
  "card-artwork-submitted": cardArtworkSubmittedTemplate,
  "registration-cancelled": registrationCancelledTemplate,
  "event-cancelled": eventCancelledTemplate,
  reminder: reminderTemplate,
  "option-requested": optionRequestedTemplate,
  "option-reminder": optionReminderTemplate,
  "option-activated": optionActivatedTemplate,
  "scan-agent-invited": scanAgentInvitedTemplate,
  "report-ready": reportReadyTemplate,
  "sponsor-inquiry": sponsorInquiryTemplate,
  "sponsor-inquiry-received": sponsorInquiryReceivedTemplate,
  "support-request-received": supportRequestReceivedTemplate,
  "support-request-updated": supportRequestUpdatedTemplate,
  "data-request-received": dataRequestReceivedTemplate,
  "data-request-closed": dataRequestClosedTemplate,
  "account-deleted": accountDeletedTemplate,
  "registrant-data-corrected": registrantDataCorrectedTemplate,
} as const;

export type EmailTemplateName = keyof typeof EMAIL_TEMPLATES;
export type EmailPayload<N extends EmailTemplateName> = z.input<
  (typeof EMAIL_TEMPLATES)[N]["payloadSchema"]
>;

export function isEmailTemplateName(name: string): name is EmailTemplateName {
  return Object.hasOwn(EMAIL_TEMPLATES, name);
}

export type RenderedEmail = { subject: string; html: string; text: string; replyTo?: string };

/**
 * Renders a template in one locale: subject, HTML and its plain-text alternative.
 * Throws when the payload does not match the template's schema (a programming error).
 */
export async function renderEmail<N extends EmailTemplateName>(
  name: N,
  payload: unknown,
  locale: Locale,
  delivery?: { recipient: string; requestedAt: Date },
): Promise<RenderedEmail> {
  // Each template parses its own payload, so the widened type stays sound.
  const template: EmailTemplate<z.ZodType> = EMAIL_TEMPLATES[name];
  const parsed = template.payloadSchema.parse(payload);
  const messages = await loadMessages(locale);
  const common = createTranslator({ locale, messages, formats, namespace: "common" });
  const layout = createTranslator({ locale, messages, formats, namespace: "email.layout" });
  const appName = common("appName");
  const { subject, element, textLead, replyTo } = template.build(parsed, {
    locale,
    messages,
    ...(delivery
      ? {
          request: {
            requestedAt: delivery.requestedAt,
            maskedEmail: `${delivery.recipient.slice(0, 1)}•••@${delivery.recipient.split("@")[1] ?? ""}`,
          },
        }
      : {}),
    chrome: {
      locale,
      appName,
      logoUrl: new URL("/email/logo.png", publicEnv.NEXT_PUBLIC_APP_URL).href,
      wordmarkUrl: new URL("/email/wordmark.png", publicEnv.NEXT_PUBLIC_APP_URL).href,
      accountLabel: layout("account"),
      accountUrl: absoluteUrl(locale, "/profile"),
      languages: {
        fr: absoluteUrl("fr", "/profile"),
        ar: absoluteUrl("ar", "/profile"),
        en: absoluteUrl("en", "/profile"),
      },
      celebrateUrl: new URL("/email/logo-celebrate.png", publicEnv.NEXT_PUBLIC_APP_URL).href,
      securityUrl: new URL("/email/security.png", publicEnv.NEXT_PUBLIC_APP_URL).href,
      alertUrl: new URL("/email/alert.png", publicEnv.NEXT_PUBLIC_APP_URL).href,
      credit: layout("credit", { appName, agency: AGENCY_NAME }),
      remindersLabel: layout("reminders"),
      remindersUrl: absoluteUrl(locale, "/profile"),
      privacyLabel: layout("privacy"),
      privacyUrl: absoluteUrl(locale, "/privacy"),
    },
  });
  const html = await render(element);
  return {
    subject,
    html,
    // Headings keep their case: upper-casing would garble Arabic and read as shouting.
    text: `${textLead ? `${textLead}\n\n` : ""}${toPlainText(html, { selectors: [{ selector: "h1", options: { uppercase: false } }] })}`,
    ...(replyTo ? { replyTo } : {}),
  };
}
