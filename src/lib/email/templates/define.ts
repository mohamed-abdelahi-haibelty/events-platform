import type { Messages } from "next-intl";
import type { ReactElement } from "react";
import type { z } from "zod";

import type { Locale } from "../../config";
import type { EmailChrome } from "./layout";

export type TemplateContext = {
  locale: Locale;
  request?: { requestedAt: Date; maskedEmail: string };
  /** The locale's whole catalogue: templates read their own `email.*` namespace. */
  messages: Messages;
  /** Header and footer text shared by every email; each template adds its label. */
  chrome: Omit<EmailChrome, "headerLabel" | "preview" | "reason">;
};

export type EmailTemplate<S extends z.ZodType> = {
  /** Validated when the email is enqueued and again when it is rendered. */
  payloadSchema: S;
  build(
    payload: z.infer<S>,
    context: TemplateContext,
  ): {
    subject: string;
    element: ReactElement;
    textLead?: string;
    /** Where a reply goes (a sponsor writing through the platform), never the sender. */
    replyTo?: string;
  };
};

/** Identity helper that keeps the payload type tied to the schema. */
export function defineTemplate<S extends z.ZodType>(template: EmailTemplate<S>): EmailTemplate<S> {
  return template;
}
