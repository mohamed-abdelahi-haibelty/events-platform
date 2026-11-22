import { createTranslator } from "next-intl";
import { Text } from "react-email";
import { z } from "zod";

import { DATA_REQUEST_DUE_DAYS, PRIVACY } from "../../config";
import { getAppFormatter } from "../../i18n/format";
import { formats } from "../../i18n/formats";
import { defineTemplate } from "./define";
import { absoluteUrl } from "./links";
import { EmailLayout } from "./layout";
import { BadNewsContent, EmailAction, GoodNewsContent } from "./patterns";
import { emailTheme } from "./theme";

// The kinds of request, as stored (kept here: lib never imports features).
const kindSchema = z.enum(["access", "rectification", "deletion"]);
type Kind = z.infer<typeof kindSchema>;
const text = { margin: "12px 0 0", fontSize: "15px", lineHeight: 1.5 } as const;

function kindLabel(t: (key: Kind) => string, kind: Kind) {
  switch (kind) {
    case "access":
      return t("access");
    case "rectification":
      return t("rectification");
    case "deletion":
      return t("deletion");
    default: {
      const unreachable: never = kind;
      return unreachable;
    }
  }
}

/** The person's acknowledgement: the request is recorded and answered before its due date. */
export const dataRequestReceivedTemplate = defineTemplate({
  payloadSchema: z.strictObject({
    kind: kindSchema,
    dueAt: z.iso.datetime(),
    manualReview: z.boolean(),
  }),
  build(payload, { locale, messages, chrome }) {
    const t = createTranslator({
      locale,
      messages,
      formats,
      namespace: "email.dataRequestReceived",
    });
    const kinds = createTranslator({ locale, messages, formats, namespace: "privacy.kinds" });
    const date = getAppFormatter({ locale }).dateTime(new Date(payload.dueAt), "eventCardDate");
    const values = { kind: kindLabel(kinds, payload.kind), appName: chrome.appName };
    const shared = {
      ...chrome,
      headerLabel: t("label"),
      preview: t("preview", values),
      reason: t("reason", values),
    };
    const next =
      payload.kind !== "deletion"
        ? t("due", { date })
        : payload.manualReview
          ? t("deletionManual", { date })
          : t("deletionDeactivated", { date, days: String(DATA_REQUEST_DUE_DAYS) });
    return {
      subject: t("subject"),
      element: (
        <EmailLayout chrome={shared}>
          <GoodNewsContent chrome={shared} title={t("title")} intro={t("intro", values)}>
            <Text style={text}>{next}</Text>
            {payload.kind === "deletion" && !payload.manualReview ? null : (
              <EmailAction href={absoluteUrl(locale, "/profile/privacy")}>
                {t("action")}
              </EmailAction>
            )}
          </GoodNewsContent>
        </EmailLayout>
      ),
    };
  },
});

/** The request is closed, with the team's answer. */
export const dataRequestClosedTemplate = defineTemplate({
  payloadSchema: z.strictObject({
    kind: kindSchema,
    note: z.string().trim().min(1).max(PRIVACY.noteMaxLength),
  }),
  build(payload, { locale, messages, chrome }) {
    const t = createTranslator({ locale, messages, formats, namespace: "email.dataRequestClosed" });
    const kinds = createTranslator({ locale, messages, formats, namespace: "privacy.kinds" });
    const values = { kind: kindLabel(kinds, payload.kind), appName: chrome.appName };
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
                ...text,
                padding: "12px 16px",
                borderRadius: emailTheme.blockRadius,
                background: emailTheme.surface,
                whiteSpace: "pre-line",
              }}
              dir="auto"
            >
              {payload.note}
            </Text>
            <EmailAction href={absoluteUrl(locale, "/profile/privacy")}>{t("action")}</EmailAction>
          </GoodNewsContent>
        </EmailLayout>
      ),
    };
  },
});

/** The last email to an erased account, sent before its address is removed. */
export const accountDeletedTemplate = defineTemplate({
  payloadSchema: z.strictObject({}),
  build(_payload, { locale, messages, chrome }) {
    const t = createTranslator({ locale, messages, formats, namespace: "email.accountDeleted" });
    const shared = {
      ...chrome,
      headerLabel: t("label"),
      preview: t("intro", { appName: chrome.appName }),
      reason: t("reason", { appName: chrome.appName }),
    };
    return {
      subject: t("subject"),
      element: (
        <EmailLayout chrome={shared}>
          <BadNewsContent chrome={shared} title={t("title")} intro={shared.preview}>
            <Text style={text}>{t("kept")}</Text>
          </BadNewsContent>
        </EmailLayout>
      ),
    };
  },
});

/** To an organizer: a participant's data for their event was corrected at their request. */
export const registrantDataCorrectedTemplate = defineTemplate({
  payloadSchema: z.strictObject({
    eventTitle: z.string().trim().min(1).max(200),
    registrantsUrl: z.url(),
  }),
  build(payload, { locale, messages, chrome }) {
    const t = createTranslator({
      locale,
      messages,
      formats,
      namespace: "email.registrantDataCorrected",
    });
    const values = { title: payload.eventTitle, appName: chrome.appName };
    const shared = {
      ...chrome,
      headerLabel: t("label"),
      preview: t("preview", values),
      reason: t("reason", values),
    };
    return {
      subject: t("subject", values),
      element: (
        <EmailLayout chrome={shared}>
          <GoodNewsContent chrome={shared} title={t("title")} intro={t("intro", values)}>
            <Text style={text}>{t("exports")}</Text>
            <EmailAction href={payload.registrantsUrl}>{t("action")}</EmailAction>
          </GoodNewsContent>
        </EmailLayout>
      ),
    };
  },
});
