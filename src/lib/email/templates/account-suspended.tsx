import { createTranslator } from "next-intl";
import { z } from "zod";
import { formats } from "../../i18n/formats";
import { serverEnv } from "../../env";
import { defineTemplate } from "./define";
import { EmailLayout } from "./layout";
import { BadNewsContent, EmailAction } from "./patterns";

export const accountSuspendedTemplate = defineTemplate({
  payloadSchema: z.strictObject({}),
  build(_payload, { locale, messages, chrome }) {
    const t = createTranslator({ locale, messages, formats, namespace: "email.accountSuspended" });
    const shared = {
      ...chrome,
      headerLabel: t("label"),
      preview: t("intro", { appName: chrome.appName }),
      reason: t("reason"),
    };
    const contact = serverEnv.AGENCY_CONTACT_EMAIL;
    const agencyForm =
      locale === "en"
        ? "https://www.hamed-events.com/en/contact"
        : "https://www.hamed-events.com/contact";
    return {
      subject: t("title"),
      ...(contact ? { replyTo: contact } : {}),
      element: (
        <EmailLayout chrome={shared}>
          <BadNewsContent chrome={shared} title={t("title")} intro={shared.preview}>
            <EmailAction href={contact ? `mailto:${contact}` : agencyForm}>
              {t("action")}
            </EmailAction>
          </BadNewsContent>
        </EmailLayout>
      ),
    };
  },
});
