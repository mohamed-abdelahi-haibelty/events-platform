import { getTranslations } from "next-intl/server";
import { connection } from "next/server";
import { z } from "zod";

import { getAuditWording } from "@/features/audit/components/describe";
import { familyOf } from "@/features/audit/lib/families";
import { parseAuditFilters } from "@/features/audit/lib/filters";
import { prepareAuditExport, resolveActorId } from "@/features/audit/queries";
import { writeAudit } from "@/lib/audit";
import { requireAdmin } from "@/lib/authz";
import { AUDIT, DEFAULT_LOCALE, LOCALES } from "@/lib/config";
import { errorResponse } from "@/lib/errors/http";

const localeSchema = z.enum(LOCALES).catch(DEFAULT_LOCALE);

/**
 * The filtered log as a CSV file, for administrators: bounded (`AUDIT.exportMaxRows`)
 * and streamed in batches. The export is itself logged before the first byte; if that
 * entry cannot be written the request fails and no file exists.
 */
export async function GET(request: Request) {
  await connection();
  const url = new URL(request.url);
  const params = Object.fromEntries(url.searchParams);
  const locale = localeSchema.parse(params.locale);
  const errors = await getTranslations({ locale, namespace: "errors" });
  const actor = await requireAdmin();
  if (!actor.ok) return errorResponse(actor.code, errors(actor.code));

  const filters = parseAuditFilters(params);
  const { db } = await import("@/db");
  const { count, batches } = await prepareAuditExport(db, filters, locale);
  if (count > AUDIT.exportMaxRows)
    return errorResponse("EXPORT_TOO_LARGE", errors("EXPORT_TOO_LARGE"));

  const actorFilter = await resolveActorId(db, filters);
  await db.transaction((tx) =>
    writeAudit(tx, {
      actorId: actor.value.userId,
      actorRole: "admin",
      action: "audit_log.exported",
      entityType: "user",
      entityId: actor.value.userId,
      metadata: {
        count,
        format: "csv",
        filters: {
          ...(filters.family ? { family: filters.family } : {}),
          ...(actorFilter ? { actor: actorFilter } : {}),
          ...(filters.entityType ? { entityType: filters.entityType } : {}),
          ...(filters.entity ? { entity: filters.entity } : {}),
          ...(filters.from ? { from: filters.from } : {}),
          ...(filters.to ? { to: filters.to } : {}),
          // A search by name is recorded as a fact, never as the typed text.
          ...((filters.actor && "name" in filters.actor) || filters.entityName
            ? { search: true as const }
            : {}),
        },
      },
    }),
  );

  const t = await getTranslations({ locale, namespace: "auditLog" });
  const [wording, { csvStream }] = await Promise.all([
    getAuditWording(locale),
    import("@/features/registrations/lib/spreadsheet"),
  ]);
  const header = [
    t("columns.when"),
    t("columns.action"),
    t("detail.code"),
    t("detail.family"),
    t("columns.actor"),
    t("detail.role"),
    t("detail.entity"),
    t("detail.entityId"),
    t("detail.metadata"),
  ];
  async function* pages() {
    for await (const batch of batches)
      yield batch.map((entry) => [
        entry.createdAt.toISOString(),
        wording.describe(entry),
        entry.action,
        familyOf(entry.action) ?? "",
        wording.actor(entry),
        wording.role(entry),
        [wording.entityType(entry.entityType), entry.entityLabel].filter(Boolean).join(" · "),
        entry.entityId,
        JSON.stringify(entry.metadata),
      ]);
  }
  const day = new Date().toISOString().slice(0, 10);
  return new Response(csvStream(header, pages()), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="audit-log-${day}.csv"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "X-Robots-Tag": "noindex",
    },
  });
}
