import { z } from "zod";

import { ADMIN } from "@/lib/config";

/**
 * Where a custom design is: being drawn (draft), sent back by the organizer (changes),
 * with the organizer (waiting) or approved. The list puts "changes" first: that work is
 * the administrator's.
 */
export const TEMPLATE_STAGES = ["changes", "draft", "waiting", "approved"] as const;
export type TemplateStage = (typeof TEMPLATE_STAGES)[number];

export const TEMPLATE_TABS = ["all", ...TEMPLATE_STAGES] as const;
export type TemplateTab = (typeof TEMPLATE_TABS)[number];

export function templateStage(
  status: "draft" | "approved",
  review: "pending" | "changes_requested" | "approved" | null,
): TemplateStage {
  if (status === "approved") return "approved";
  if (review === "pending") return "waiting";
  if (review === "changes_requested") return "changes";
  return "draft";
}

/** The templates page: which list, its search and page, and which page part is open. */
export const templatesParamsSchema = z.object({
  tab: z.enum(TEMPLATE_TABS).catch("all"),
  q: z.string().trim().min(1).max(ADMIN.searchMaxLength).optional().catch(undefined),
  cursor: z.string().max(200).optional().catch(undefined),
  back: z.literal("1").optional().catch(undefined),
  /** The requests' own page. */
  requests: z.string().max(200).optional().catch(undefined),
  requestsBack: z.literal("1").optional().catch(undefined),
  /** What the last action did ("saved", "duplicated", "restored"…). */
  done: z.string().max(30).optional().catch(undefined),
});
export type TemplatesParams = z.infer<typeof templatesParamsSchema>;

/** A link's query without what is at its default. */
export function templatesQuery(params: Partial<TemplatesParams>): Record<string, string> {
  const { tab, q, cursor, back, requests, requestsBack } = params;
  return {
    ...(tab && tab !== "all" ? { tab } : {}),
    ...(q ? { q } : {}),
    ...(cursor ? { cursor } : {}),
    ...(cursor && back ? { back } : {}),
    ...(requests ? { requests } : {}),
    ...(requests && requestsBack ? { requestsBack } : {}),
  };
}

/** Shown under a colour that fails: "1,6:1" against the minimum. */
export function formatRatio(ratio: number, locale: string) {
  return `${new Intl.NumberFormat(locale === "ar" ? "ar-u-nu-latn" : locale, {
    maximumFractionDigits: 1,
  }).format(Math.floor(ratio * 10) / 10)}:1`;
}

/** A hex colour typed or pasted ("#0F766E", "0f766e", " #0f766e "), or null. */
export function parseHex(value: string): string | null {
  const match = /^#?([\da-f]{6})$/i.exec(value.trim());
  return match?.[1] ? match[1].toUpperCase() : null;
}
