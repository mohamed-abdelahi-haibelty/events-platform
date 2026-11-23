import { getTranslations } from "next-intl/server";

import { buttonVariants } from "@/components/ui/button-variants";
import { InstallBannerClient } from "./install-banner-client";

const buttonClasses = {
  install: buttonVariants({ variant: "secondary", size: "md" }),
  dismiss: buttonVariants({ variant: "icon" }),
};

export async function InstallBanner({ trigger }: { trigger: "calendar" | "scanner" }) {
  const t = await getTranslations("install");
  return (
    <InstallBannerClient
      trigger={trigger}
      description={trigger === "calendar" ? t("calendar") : t("scanner")}
      install={t("action")}
      dismiss={t("dismiss")}
      buttonClasses={buttonClasses}
    />
  );
}
