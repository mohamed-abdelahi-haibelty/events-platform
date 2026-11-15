import "server-only";
import { getTranslations } from "next-intl/server";
export async function getProfileLabels(onboarding = false) {
  const t = await getTranslations("profile");
  return {
    firstName: t("firstName"),
    lastName: t("lastName"),
    birthDate: t("birthDate"),
    phone: t("phone"),
    cityId: t("city"),
    email: t("email"),
    chooseCity: t("chooseCity"),
    chooseDate: t("chooseDate"),
    submit: onboarding ? t("continue") : t("save"),
    pending: t("saving"),
    saved: t("saved"),
  };
}
export async function getInterestsLabels(onboarding = false) {
  const t = await getTranslations("profile");
  return {
    title: t("interests"),
    hint: t("interestsHint"),
    submit: onboarding ? t("finish") : t("save"),
    pending: t("saving"),
    skip: t("skip"),
    saved: t("saved"),
  };
}
