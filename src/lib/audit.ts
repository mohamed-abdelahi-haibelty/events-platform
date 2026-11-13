import { z } from "zod";
import type { Transaction } from "@/db";
import { auditLog } from "@/db/schema/audit";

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
  // Closed metadata: IDs/counts only, never reason text, names, email or input bodies.
  metadata: z
    .strictObject({
      count: z.number().int().nonnegative().optional(),
      relatedId: z.uuid().optional(),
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
  await tx.insert(auditLog).values(entrySchema.parse(entry));
}
