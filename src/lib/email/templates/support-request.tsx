import { createTranslator } from "next-intl";
import { Text } from "react-email";
import { z } from "zod";

import { SUPPORT } from "../../config";
import { formats } from "../../i18n/formats";
import { defineTemplate } from "./define";
import { absoluteUrl } from "./links";
import { EmailLayout } from "./layout";
import { EmailAction, GoodNewsContent } from "./patterns";
import { emailTheme } from "./theme";

// The kinds of help, as stored on the request (kept here: lib never imports features).
const kindSchema = z.enum(["communication", "organization", "sponsorship", "other"]);
type Kind = z.infer<typeof kindSchema>;

function kindLabel(t: (key: Kind) => string, kind: Kind) {
  switch (kind) {
    case "communication":
      return t("communication");
    case "organization":
      return t("organization");
    case "sponsorship":
      return t("sponsorship");
    case "other":
      return t("other");
    default: {
      const unreachable: never = kind;
      return unreachable;
    }
  }
}

export const supportRequestReceivedPayloadSchema = z.object({ kind: kindSchema });

/** The organizer's confirmation: the agency has the request and will get in touch. */
export const supportRequestReceivedTemplate = defineTemplate({
  payloadSchema: supportRequestReceivedPayloadSchema,
  build(payload, { locale, messages, chrome }) {
    const t = createTranslator({
      locale,
      messages,
      formats,
      timeZone: "UTC",
      namespace: "email.supportRequestReceived",
    });
    const tKinds = createTranslator({ locale, messages, formats, namespace: "support.kinds" });
    const values = { kind: kindLabel(tKinds, payload.kind), appName: chrome.appName };
    const shared = {
      ...chrome,
      headerLabel: t("label"),
      preview: t("preview", values),
      reason: t("reason", values),
    };
    return {
      subject: t("subject"),
      element: (
        <EmailLayout chrome={shared}>
          <GoodNewsContent chrome={shared} title={t("title")} intro={t("intro", values)}>
            <Text style={{ margin: "12px 0 0", fontSize: "15px", lineHeight: 1.5 }}>
              {t("next")}
            </Text>
            <EmailAction href={absoluteUrl(locale, "/organizer/support")}>
              {t("action")}
            </EmailAction>
          </GoodNewsContent>
        </EmailLayout>
      ),
    };
  },
});

export const supportRequestUpdatedPayloadSchema = z.object({
  kind: kindSchema,
  note: z.string().trim().min(1).max(SUPPORT.publicNoteMaxLength),
});

/** The agency's reply (the public note) on the organizer's request. */
export const supportRequestUpdatedTemplate = defineTemplate({
  payloadSchema: supportRequestUpdatedPayloadSchema,
  build(payload, { locale, messages, chrome }) {
    const t = createTranslator({
      locale,
      messages,
      formats,
      timeZone: "UTC",
      namespace: "email.supportRequestUpdated",
    });
    const tKinds = createTranslator({ locale, messages, formats, namespace: "support.kinds" });
    const values = { kind: kindLabel(tKinds, payload.kind), appName: chrome.appName };
    const shared = {
      ...chrome,
      headerLabel: t("label"),
      preview: t("preview", values),
      reason: t("reason", values),
    };
    return {
      subject: t("subject"),
      element: (
        <EmailLayout chrome={shared}>
          <GoodNewsContent chrome={shared} title={t("title")} intro={t("intro", values)}>
            <Text
              style={{
                margin: "12px 0 0",
                padding: "12px 16px",
                borderRadius: emailTheme.blockRadius,
                background: emailTheme.surface,
                fontSize: "15px",
                lineHeight: 1.5,
                whiteSpace: "pre-line",
              }}
            >
              {payload.note}
            </Text>
            <EmailAction href={absoluteUrl(locale, "/organizer/support")}>
              {t("action")}
            </EmailAction>
          </GoodNewsContent>
        </EmailLayout>
      ),
    };
  },
});
