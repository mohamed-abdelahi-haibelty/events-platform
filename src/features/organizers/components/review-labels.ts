import "server-only";

import { getTranslations } from "next-intl/server";

import type { OrganizerStatus } from "../lib/status";
import type { OrganizerType } from "../schemas";

/** Translated organization types and statuses for the admin console (literal keys). */
export async function getReviewLabels() {
  const tTypes = await getTranslations("organizerApplication.types");
  const tStatus = await getTranslations("admin.status");
  const types: Record<OrganizerType, string> = {
    company: tTypes("company"),
    association: tTypes("association"),
    public_body: tTypes("public_body"),
    school: tTypes("school"),
    individual: tTypes("individual"),
    other: tTypes("other"),
  };
  const statuses: Record<OrganizerStatus, string> = {
    pending: tStatus("pending"),
    approved: tStatus("approved"),
    rejected: tStatus("rejected"),
    suspended: tStatus("suspended"),
  };
  return { types, statuses };
}
