import "server-only";
import { getTranslations } from "next-intl/server";
import { MEDIA, ORGANIZER } from "@/lib/config";
import type { ApplicationFormLabels } from "./application-form";
import type { ProfileFieldLabels } from "./profile-fields";

export async function getProfileFieldLabels(): Promise<ProfileFieldLabels> {
  const t = await getTranslations("organizerApplication");
  const settings = await getTranslations("organizerSettings");
  return {
    name: t("name"),
    organizationType: t("organizationType"),
    chooseType: t("chooseType"),
    types: {
      company: t("types.company"),
      association: t("types.association"),
      public_body: t("types.public_body"),
      school: t("types.school"),
      individual: t("types.individual"),
      other: t("types.other"),
    },
    city: t("city"),
    chooseCity: t("chooseCity"),
    description: t("description"),
    descriptionHint: t("descriptionHint", { min: ORGANIZER.descriptionMinLength }),
    descriptionCount: settings("descriptionCount", {
      count: "{count}",
      max: ORGANIZER.descriptionMaxLength,
    }),
    website: t("website"),
    websiteHint: t("websiteHint"),
    contactEmail: t("contactEmail"),
    contactPhone: t("contactPhone"),
    contactHint: t("contactHint"),
  };
}

export async function getApplicationLabels(): Promise<ApplicationFormLabels> {
  const t = await getTranslations("organizerApplication");
  return {
    ...(await getProfileFieldLabels()),
    stepOne: t("stepOne"),
    stepTwo: t("stepTwo"),
    stepOneProgress: t("stepProgress", { step: 1, total: 2, title: t("stepOne") }),
    stepTwoProgress: t("stepProgress", { step: 2, total: 2, title: t("stepTwo") }),
    logo: t("logo"),
    documents: t("documents"),
    documentsHint: t("documentsHint", {
      max: ORGANIZER.maxDocuments,
      megabytes: MEDIA.maxUploadBytes / (1024 * 1024),
    }),
    declaration: t("declaration"),
    next: t("next"),
    back: t("back"),
    submit: t("submit"),
    pending: t("pending"),
  };
}

/** Display names for documents already attached to a rejected application. */
export async function getAttachedDocumentNames(documents: { publicId: string; format: string }[]) {
  const t = await getTranslations("organizerApplication");
  return documents.map((document, index) => ({
    publicId: document.publicId,
    name: t("attachedDocument", { number: index + 1, format: document.format.toUpperCase() }),
  }));
}
