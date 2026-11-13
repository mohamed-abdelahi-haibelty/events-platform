import { createTranslator } from "next-intl";
import { Heading, Text } from "react-email";
import { z } from "zod";

import { formats } from "../../i18n/formats";
import { defineTemplate } from "./define";
import { EmailLayout, fontFor } from "./layout";
import { emailTheme } from "./theme";

export const verificationCodePayloadSchema = z.object({
  code: z.string().regex(/^\d{6}$/),
  expiresInMinutes: z.number().int().min(1).max(60),
});

/** "482913" → "482 913", as in the design; the code stays left to right in Arabic. */
function groupDigits(code: string) {
  return `${code.slice(0, 3)} ${code.slice(3)}`;
}

/** Sign-in code (design `email-01-code`). Sent immediately with `sendNow`, never queued. */
export const verificationCodeTemplate = defineTemplate({
  payloadSchema: verificationCodePayloadSchema,
  build(payload, { locale, messages, chrome }) {
    const t = createTranslator({ locale, messages, formats, namespace: "email.verificationCode" });
    const values = { appName: chrome.appName, minutes: payload.expiresInMinutes };
    return {
      subject: t("subject", values),
      element: (
        <EmailLayout chrome={{ ...chrome, headerLabel: t("label"), preview: t("preview", values) }}>
          <Heading
            as="h1"
            style={{
              margin: "0 0 16px",
              fontFamily: fontFor(locale, true),
              fontWeight: 800,
              fontSize: "26px",
              lineHeight: 1.2,
              letterSpacing: locale === "ar" ? "normal" : "-0.03em",
              color: emailTheme.ink,
            }}
          >
            {t("title")}
          </Heading>
          <Text style={{ margin: "0 0 16px", fontSize: "15px", lineHeight: 1.6 }}>
            {t("intro", values)}
          </Text>
          <Text
            dir="ltr"
            style={{
              margin: "0 0 16px",
              padding: "18px",
              backgroundColor: emailTheme.accent,
              borderRadius: emailTheme.blockRadius,
              textAlign: "center",
              fontFamily: emailTheme.fontLatinDisplay,
              fontWeight: 800,
              fontSize: "40px",
              lineHeight: 1.2,
              letterSpacing: "0.3em",
              // Letter spacing also trails the last digit; indenting by the same amount re-centres it.
              textIndent: "0.3em",
              color: emailTheme.ink,
            }}
          >
            {groupDigits(payload.code)}
          </Text>
          <Text style={{ margin: 0, fontSize: "13px", lineHeight: 1.6, color: emailTheme.muted }}>
            {t("ignore")}
          </Text>
        </EmailLayout>
      ),
    };
  },
});
