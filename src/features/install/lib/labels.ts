import "server-only";

import { getTranslations } from "next-intl/server";

import type { GuideDialogLabels } from "../components/install-guide-dialog";

/** Labels of the native install sheet (the registration offer on Chromium). */
export async function getInstallLabels() {
  const t = await getTranslations("install");
  return {
    title: t("title"),
    install: t("action"),
    dismiss: t("dismiss"),
    close: t("close"),
  };
}

/** Every string of the animated install guide, in the request's locale. */
export async function getInstallGuideLabels(): Promise<GuideDialogLabels> {
  const t = await getTranslations("install");
  const common = await getTranslations("common");
  const appName = common("appName");
  return {
    appName,
    title: t("title"),
    intro: t("intro"),
    registration: t("registration"),
    gotIt: t("gotIt"),
    close: t("close"),
    install: t("action"),
    openInSafari: t("openInSafari"),
    openInChrome: t("openInChrome"),
    manual: t("manual"),
    desktopStep: t("desktopStep"),
    // Placeholders kept for the demo, which knows the step count.
    stepOf: t("stepOf", { current: "{current}", total: "{total}" }),
    previous: t("previous"),
    next: t("next"),
    pause: t("pause"),
    play: t("play"),
    uiAddToHome: t("uiAddToHome"),
    uiAdd: t("uiAdd"),
    uiInstallApp: t("uiInstallApp"),
    uiInstall: t("uiInstall"),
    uiOpenInBrowser: t("uiOpenInBrowser"),
    iosSharePhone: t("iosSharePhone"),
    iosShareTablet: t("iosShareTablet"),
    iosShareOther: t("iosShareOther"),
    iosAdd: t("iosAdd"),
    iosConfirm: t("iosConfirm"),
    androidMenu: t("androidMenu"),
    androidInstall: t("androidInstall"),
    androidConfirm: t("androidConfirm"),
    whatsapp: t("whatsapp"),
    facebook: t("facebook"),
    instagram: t("instagram"),
    tiktok: t("tiktok"),
    otherBrowser: t("otherBrowser"),
    inAppOpen: t("inAppOpen"),
    inAppReopenedSafari: t("inAppReopenedSafari"),
    inAppReopenedChrome: t("inAppReopenedChrome"),
    done: t("done", { appName }),
  };
}
