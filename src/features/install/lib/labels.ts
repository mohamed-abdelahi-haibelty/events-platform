import "server-only";

import { getTranslations } from "next-intl/server";

export async function getInstallLabels() {
  const t = await getTranslations("install");
  return {
    title: t("title"),
    install: t("action"),
    dismiss: t("dismiss"),
    close: t("close"),
    gotIt: t("gotIt"),
    iosSharePhone: t("iosSharePhone"),
    iosShareTablet: t("iosShareTablet"),
    iosAdd: t("iosAdd"),
    iosConfirm: t("iosConfirm"),
    browserSafari: t("browserSafari"),
    browserChrome: t("browserChrome"),
    whatsapp: t("whatsapp"),
    facebook: t("facebook"),
    instagram: t("instagram"),
    tiktok: t("tiktok"),
    otherBrowser: t("otherBrowser"),
    copy: t("copy"),
    copied: t("copied"),
    copyFailed: t("copyFailed"),
  };
}
