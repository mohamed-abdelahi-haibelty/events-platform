import assert from "node:assert/strict";
import { setTimeout } from "node:timers/promises";

import { sql } from "drizzle-orm";

import { connectAuditDatabase } from "./database";

async function main() {
  const { db, pool } = connectAuditDatabase(true);
  try {
    switch (process.argv[2]) {
      case "connections": {
        let peak = 0;
        let limit = 0;
        for (let i = 0; i < 65; i++) {
          const { rows } = await db.execute<{ open: number; limit: number }>(sql`
            select count(*)::int as open, current_setting('max_connections')::int as limit
            from pg_stat_activity where backend_type = 'client backend' and pid <> pg_backend_pid()
          `);
          const snapshot = rows[0];
          if (!snapshot) throw new Error("Missing connection sample.");
          peak = Math.max(peak, snapshot.open);
          limit = snapshot.limit;
          await setTimeout(1000);
        }
        console.info(`Postgres client backends peaked at ${peak} of ${limit} sampled connections.`);
        assert.ok(peak < limit);
        break;
      }
      case "registration": {
        const { rows } = await db.execute<{
          capacity: number;
          counter: number;
          confirmed: number;
        }>(sql`
          select e.capacity, e.registered_count as counter, count(r.id)::int as confirmed
          from events e left join registrations r on e.id = r.event_id and r.status = 'confirmed'
          where e.slug = 'launch-audit-event-1' group by e.id
        `);
        assert.deepEqual(rows[0], { capacity: 300, counter: 300, confirmed: 300 });
        console.info("Postgres confirms 300 registrations and the capacity counter is 300.");
        break;
      }
      case "eventDay": {
        const { rows } = await db.execute<{ checkins: number }>(sql`
          select count(c.id)::int as checkins from check_ins c
          join registrations r on c.registration_id = r.id
          join events e on r.event_id = e.id
          where e.slug = 'launch-audit-event-2' and c.removed_at is null
        `);
        assert.equal(rows[0]?.checkins, 2000);
        console.info("Postgres confirms 2,000 distinct live check-ins.");
        break;
      }
      default:
        throw new Error("Use connections, registration, or eventDay.");
    }
  } finally {
    await pool.end();
  }
}

main().catch((error: unknown) => {
  console.error(
    error instanceof assert.AssertionError ? error.message : "Load verification failed.",
  );
  process.exitCode = 1;
});
