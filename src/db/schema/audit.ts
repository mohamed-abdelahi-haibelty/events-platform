import { index, jsonb, pgTable, text } from "drizzle-orm/pg-core";
import { createdAt, id } from "./_shared";

/**
 * The database rejects updates, truncation and deletes outside its bounded retention
 * routine. Actor IDs survive account anonymisation without a
 * cascading identity FK.
 */
export const auditLog = pgTable(
  "audit_log",
  {
    id: id(),
    actorId: text("actor_id"),
    actorRole: text("actor_role").notNull(),
    action: text("action").notNull(),
    entityType: text("entity_type").notNull(),
    entityId: text("entity_id").notNull(),
    metadata: jsonb("metadata").notNull(),
    ipHash: text("ip_hash"),
    createdAt: createdAt(),
  },
  (table) => [
    index("audit_log_actor_idx").on(table.actorId),
    index("audit_log_created_idx").on(table.createdAt),
    // The log viewer's action-family filter, newest first.
    index("audit_log_action_created_idx").on(table.action, table.createdAt),
    // An entity's history (admin review timelines), newest first.
    index("audit_log_entity_idx").on(table.entityType, table.entityId, table.createdAt),
  ],
);
