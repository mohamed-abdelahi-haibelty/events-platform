import { render, toPlainText } from "@react-email/render";
import { createTranslator } from "next-intl";
import type { z } from "zod";

import { AGENCY_NAME, type Locale } from "../../config";
import { publicEnv } from "../../env";
import { formats } from "../../i18n/formats";
import { loadMessages } from "../../i18n/messages";
import { routing } from "../../i18n/routing";
import { verificationCodeTemplate } from "./verification-code";

/** Every email the product sends. A feature adds its template here. */
export const EMAIL_TEMPLATES = {
  "verification-code": verificationCodeTemplate,
} as const;

export type EmailTemplateName = keyof typeof EMAIL_TEMPLATES;
export type EmailPayload<N extends EmailTemplateName> = z.input<
  (typeof EMAIL_TEMPLATES)[N]["payloadSchema"]
>;

export function isEmailTemplateName(name: string): name is EmailTemplateName {
  return Object.hasOwn(EMAIL_TEMPLATES, name);
}

export type RenderedEmail = { subject: string; html: string; text: string };

type PathKey = keyof typeof routing.pathnames;

/** Absolute, localised link to an app page (`/privacy` → `…/fr/confidentialite`). */
export function absoluteUrl(locale: Locale, path: PathKey): string {
  const entry = routing.pathnames[path];
  const localised = typeof entry === "string" ? entry : entry[locale];
  return new URL(`/${locale}${localised === "/" ? "" : localised}`, publicEnv.NEXT_PUBLIC_APP_URL)
    .href;
}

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
  const template = EMAIL_TEMPLATES[name];
  const parsed = template.payloadSchema.parse(payload);
  const messages = await loadMessages(locale);
  const common = createTranslator({ locale, messages, formats, namespace: "common" });
  const layout = createTranslator({ locale, messages, formats, namespace: "email.layout" });
  const appName = common("appName");
  const { subject, element, textLead } = template.build(parsed, {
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
  };
}
