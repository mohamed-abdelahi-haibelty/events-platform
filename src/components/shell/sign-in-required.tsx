import { getTranslations } from "next-intl/server";

import { EmptyState } from "@/components/empty-state";

import { SIGN_IN_REQUIRED_MIN_HEIGHT } from "./skeletons";

/** Shown in the signed-in areas until sign-in exists; the area guards replace it. */
export async function SignInRequired() {
  const t = await getTranslations("signInRequired");
  return <EmptyState message={t("message")} className={SIGN_IN_REQUIRED_MIN_HEIGHT} />;
}
