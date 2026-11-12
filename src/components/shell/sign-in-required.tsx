import { getTranslations } from "next-intl/server";

import { EmptyState } from "@/components/empty-state";

/** Shown in the signed-in areas until sign-in exists; the area guards replace it. */
export async function SignInRequired() {
  const t = await getTranslations("signInRequired");
  return <EmptyState message={t("message")} />;
}
