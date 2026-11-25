import { createHmac } from "node:crypto";
import { z } from "zod";
import type { Transaction } from "@/db";
import { auditLog } from "@/db/schema/audit";
import { clientAddress } from "@/lib/client-address";
import { serverEnv } from "@/lib/env";
import { ADMIN } from "@/lib/config";

/** A state value recorded before/after a change: a code or an id, never free text. */
const stateCode = z.union([
  z.uuid(),
  z
    .string()
    .max(40)
    .regex(/^[a-z]+(?:_[a-z]+)*$/),
]);

const entrySchema = z.strictObject({
  actorId: z.uuid().nullable(),
  actorRole: z.enum(["user", "admin", "system"]),
  action: z
    .string()
    .max(80)
    .regex(/^[a-z]+(?:[._][a-z]+)+$/),
  entityType: z
    .string()
    .max(40)
    .regex(/^[a-z_]+$/),
  entityId: z.uuid(),
  // Closed metadata: IDs/counts only, never names, email or input bodies. The one
  // text field is a decision reason (an administrator's refusal or suspension, an
  // organizer's cancellation), which the audit log must show next to the decision.
  // `from`/`to` are state codes (a button mode, an organizer id) so a change can be undone.
  metadata: z
    .strictObject({
      count: z.number().int().nonnegative().optional(),
      relatedId: z.uuid().optional(),
      from: stateCode.optional(),
      to: stateCode.optional(),
      reason: z.string().trim().min(1).max(ADMIN.reasonMaxLength).optional(),
      /** An export's file format and the filters it applied (codes, dates, ids only). */
      format: z.enum(["csv", "xlsx", "pdf"]).optional(),
      filters: z
        .strictObject({
          status: stateCode.optional(),
          source: stateCode.optional(),
          from: z.iso.date().optional(),
          to: z.iso.date().optional(),
          question: z.uuid().optional(),
          option: z.uuid().optional(),
          search: z.literal(true).optional(),
          /** The audit log's own export: family, actor and entity it was filtered on. */
          family: stateCode.optional(),
          actor: z.uuid().optional(),
          entityType: stateCode.optional(),
          entity: z.uuid().optional(),
        })
        .optional(),
    })
    .default({}),
  ipHash: z
    .string()
    .regex(/^[a-f0-9]{64}$/)
    .optional(),
});
export type AuditEntry = z.input<typeof entrySchema>;

/** Caller supplies its mutation's transaction so the audit and change commit together. */
export async function writeAudit(tx: Transaction, entry: AuditEntry) {
  const row = entrySchema.parse(entry);
  const secret = serverEnv.BETTER_AUTH_SECRET;
  if (
    row.actorRole !== "system" &&
    !row.ipHash &&
    process.env.VERCEL === "1" &&
    serverEnv.APP_ENV === "production" &&
    secret
  ) {
    const { headers } = await import("next/headers");
    const address = clientAddress(await headers());
    if (address !== "unknown")
      row.ipHash = createHmac("sha256", secret).update("audit-ip:").update(address).digest("hex");
  }
  await tx.insert(auditLog).values(row);
}
