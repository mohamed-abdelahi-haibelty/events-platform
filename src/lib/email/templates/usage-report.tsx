import { createTranslator } from "next-intl";
import { Text } from "react-email";
import { z } from "zod";

import { formats } from "../../i18n/formats";
import { USAGE_METRICS, type UsageMetric } from "../../usage/thresholds";
import { defineTemplate } from "./define";
import { absoluteUrl } from "./links";
import { EmailLayout } from "./layout";
import { ActionRequiredContent, EmailAction, GoodNewsContent } from "./patterns";

export const usageReportPayloadSchema = z.object({
  backup: z.object({ stale: z.boolean(), failed: z.boolean() }).optional(),
  week: z.string().regex(/^\d{4}-W\d{2}$/),
  rows: z
    .array(
      z.object({
        metric: z.enum(USAGE_METRICS),
        used: z.number().nonnegative().nullable(),
        limit: z.number().positive(),
        percent: z.number().int().nonnegative().nullable(),
        status: z.enum(["ok", "warning", "unavailable"]),
      }),
    )
    .min(1)
    .max(USAGE_METRICS.length),
});

/** The administrators' weekly provider usage, each service against its free limit. */
export const usageReportTemplate = defineTemplate({
  payloadSchema: usageReportPayloadSchema,
  build(payload, { locale, messages, chrome }) {
    const t = createTranslator({
      locale,
      messages,
      formats,
      timeZone: "UTC",
      namespace: "email.usageReport",
    });
    const labels: Record<UsageMetric, string> = {
      neonCompute: t("metrics.neonCompute"),
      neonStorage: t("metrics.neonStorage"),
      cloudinaryCredits: t("metrics.cloudinaryCredits"),
      resendDaily: t("metrics.resendDaily"),
      resendMonthly: t("metrics.resendMonthly"),
      sentryErrors: t("metrics.sentryErrors"),
      posthogEvents: t("metrics.posthogEvents"),
    };
    const backupWarning = payload.backup?.failed || payload.backup?.stale;
    const warnings =
      payload.rows.filter((row) => row.status === "warning").length +
      Number(Boolean(backupWarning));
    const values = { appName: chrome.appName, count: warnings, week: payload.week };
    const shared = {
      ...chrome,
      headerLabel: t("label"),
      preview: t("preview", values),
      reason: t("reason", values),
    };
    const Content = warnings > 0 ? ActionRequiredContent : GoodNewsContent;
    return {
      subject: t("subject", values),
      element: (
        <EmailLayout chrome={shared}>
          <Content chrome={shared} title={t("title", values)} intro={t("intro")}>
            {backupWarning ? (
              <Text style={{ fontWeight: 700 }}>
                {payload.backup?.failed ? t("backupFailed") : t("backupStale")}
              </Text>
            ) : null}
            {payload.rows.map((row) => (
              <Text
                key={row.metric}
                style={{
                  margin: "8px 0 0",
                  fontSize: "15px",
                  lineHeight: 1.5,
                  fontWeight: row.status === "warning" ? 700 : 400,
                }}
              >
                {row.used === null || row.percent === null
                  ? t("unavailable", { label: labels[row.metric] })
                  : row.status === "warning"
                    ? t("warningRow", {
                        label: labels[row.metric],
                        used: row.used,
                        limit: row.limit,
                        percent: String(row.percent),
                      })
                    : t("row", {
                        label: labels[row.metric],
                        used: row.used,
                        limit: row.limit,
                        percent: String(row.percent),
                      })}
              </Text>
            ))}
            <Text style={{ margin: "16px 0 0", fontSize: "14px", lineHeight: 1.5 }}>
              {t("vercel")}
            </Text>
            <EmailAction href={absoluteUrl(locale, "/admin")}>{t("action")}</EmailAction>
          </Content>
        </EmailLayout>
      ),
    };
  },
});
