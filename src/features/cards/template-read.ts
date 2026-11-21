import "server-only";

import { createHash } from "node:crypto";
import { eq, and } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import { cardTemplates } from "@/db/schema/card-templates";
import { events } from "@/db/schema/events";
import { resolveCardTemplate } from "./lib/template";

const standard = alias(cardTemplates, "standard_card_template");
const assigned = alias(cardTemplates, "assigned_card_template");

export const standardTemplateJoin = { table: standard, on: eq(standard.kind, "standard") };
export const assignedTemplateJoin = {
  table: assigned,
  on: and(eq(assigned.id, events.cardTemplateId), eq(assigned.kind, "custom")),
};

export const cardTemplateColumns = {
  standardConfig: standard.config,
  customConfig: assigned.config,
  customStatus: assigned.status,
  customOrganizerId: assigned.organizerId,
  eventOrganizerId: events.organizerId,
  customCardEnabled: events.customCardEnabled,
  qrEnabled: events.qrEnabled,
};

export function cardTemplateData(row: {
  standardConfig: unknown;
  customConfig: unknown;
  customStatus: string | null;
  customOrganizerId: string | null;
  eventOrganizerId: string | null;
  customCardEnabled: boolean;
  qrEnabled: boolean;
}) {
  const template = resolveCardTemplate(row.standardConfig, {
    assigned: row.customConfig !== null,
    sameOrganizer: row.eventOrganizerId !== null && row.eventOrganizerId === row.customOrganizerId,
    status: row.customStatus,
    config: row.customConfig,
    customCardEnabled: row.customCardEnabled,
  });
  const design = "version" in template ? template : null;
  const colors = design && "colors" in design ? design.colors : null;
  return {
    template,
    cardColors: colors,
    designRevision: design
      ? createHash("sha256")
          .update(JSON.stringify([design, row.qrEnabled]))
          .digest("hex")
          .slice(0, 24)
      : null,
  };
}
