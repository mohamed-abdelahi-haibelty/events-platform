import { sql } from "drizzle-orm";
import { jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";

/**
 * Captured emails for development, tests and end-to-end runs (read by the e2e sign-in
 * helper to get a code). This table exists only outside production: it is not in
 * `src/db/schema/`, so Drizzle migrations never create it; `ensureTestMailbox` does,
 * from `pnpm db:migrate` when APP_ENV is not production, and from the test setup.
 */
export const testMailbox = pgTable("test_mailbox", {
  id: uuid("id").primaryKey(),
  toAddress: text("to_address").notNull(),
  template: text("template").notNull(),
  subject: text("subject").notNull(),
  textBody: text("text_body").notNull(),
  payload: jsonb("payload").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Environments whose database gets the test mailbox. Never production. */
export function hasTestMailbox(appEnv: string | undefined): boolean {
  return appEnv === "development" || appEnv === "test" || appEnv === "preview";
}

/** Idempotent; safe on every migration run. */
export async function ensureTestMailbox<S extends Record<string, unknown>>(db: NodePgDatabase<S>) {
  await db.execute(sql`
    create table if not exists public.test_mailbox (
      id uuid primary key,
      to_address text not null,
      template text not null,
      subject text not null,
      text_body text not null,
      payload jsonb not null,
      created_at timestamp with time zone not null default now()
    )
  `);
  await db.execute(sql`
    create index if not exists test_mailbox_recipient_idx
    on public.test_mailbox (to_address, created_at desc)
  `);
}
