import { createTranslator } from "next-intl";
import { Column, Hr, Img, Row, Section, Text } from "react-email";
import { z } from "zod";

import { formats } from "../../i18n/formats";
import { getDirection } from "../../i18n/direction";
import { defineTemplate } from "./define";
import { EmailLayout } from "./layout";
import { CodeContent } from "./patterns";
import { emailTheme } from "./theme";

export const verificationCodePayloadSchema = z.object({
  code: z.string().regex(/^\d{6}$/),
  expiresInMinutes: z.number().int().min(1).max(60),
});

/** Sent immediately; the code and expiry stay readable when images are blocked. */
export const verificationCodeTemplate = defineTemplate({
  payloadSchema: verificationCodePayloadSchema,
  build(payload, { locale, messages, chrome, request }) {
    const t = createTranslator({
      locale,
      messages,
      formats,
      timeZone: "UTC",
      namespace: "email.verificationCode",
    });
    const code = `${payload.code.slice(0, 3)} ${payload.code.slice(3)}`;
    const values = { appName: chrome.appName, minutes: payload.expiresInMinutes, code };
    const shared = {
      ...chrome,
      headerLabel: t("label"),
      preview: t("preview", values),
      reason: t("reason"),
    };
    const dir = getDirection(locale);
    return {
      subject: t("subject", {
        ...values,
        code: locale === "ar" ? `\u2066${code}\u2069` : code,
      }),
      textLead: code,
      element: (
        <EmailLayout chrome={shared}>
          <CodeContent chrome={shared} title={t("title")} intro={t("intro")}>
            <Section
              dir={dir}
              style={{
                marginTop: "20px",
                padding: "14px 8px",
                borderRadius: "20px",
                border: `2px solid ${emailTheme.ink}`,
                backgroundColor: emailTheme.tile,
                textAlign: "center",
              }}
            >
              <Text
                dir="ltr"
                style={{
                  margin: 0,
                  fontFamily: emailTheme.fontLatinDisplay,
                  fontWeight: 800,
                  fontSize: "54px",
                  lineHeight: 1.1,
                  letterSpacing: "0.08em",
                  textIndent: "0.08em",
                  color: emailTheme.ink,
                  direction: "ltr",
                  unicodeBidi: "isolate",
                }}
              >
                {/* A nonbreaking space keeps both numeric groups in one bidi run
                    even when a mail client discards the direction markup. */}
                {code.replace(" ", "\u00a0")}
              </Text>
              <Text
                style={{
                  margin: "4px 0 0",
                  fontSize: "13px",
                  fontWeight: 700,
                  lineHeight: 1.5,
                  color: emailTheme.muted,
                }}
              >
                {t("validity", values)}
                {request
                  ? ` · ${t("expires", { time: new Date(request.requestedAt.getTime() + payload.expiresInMinutes * 60_000) })}`
                  : null}
              </Text>
            </Section>
          </CodeContent>
          <Section
            dir={dir}
            style={{
              marginTop: "12px",
              padding: "22px 26px",
              backgroundColor: emailTheme.tile,
              borderRadius: emailTheme.tileRadius,
              textAlign: dir === "rtl" ? "right" : "left",
            }}
          >
            <Section
              dir={dir}
              style={{
                padding: "14px 16px",
                backgroundColor: emailTheme.sky,
                borderRadius: emailTheme.blockRadius,
              }}
            >
              <Row dir={dir}>
                <Column style={{ width: "32px", verticalAlign: "top" }}>
                  <Img src={chrome.securityUrl} width="20" height="20" alt="" />
                </Column>
                <Column>
                  <Text style={{ margin: 0, fontSize: "14px", lineHeight: 1.5 }}>
                    <strong>{t("securityTitle")}</strong> {t("security")}
                  </Text>
                </Column>
              </Row>
            </Section>
            <Text
              style={{
                margin: "14px 0 0",
                fontSize: "14px",
                lineHeight: 1.5,
                color: emailTheme.muted,
              }}
            >
              {t("ignore")}
            </Text>
            {request ? (
              <>
                <Hr
                  style={{
                    border: 0,
                    borderTop: `1px solid ${emailTheme.line}`,
                    margin: "16px 0 10px",
                  }}
                />
                <Text style={{ margin: 0, fontSize: "13px", color: emailTheme.muted }}>
                  {t("requested", { date: request.requestedAt })}{" "}
                  <bdi dir="ltr">{request.maskedEmail}</bdi>
                </Text>
              </>
            ) : null}
          </Section>
        </EmailLayout>
      ),
    };
  },
});
