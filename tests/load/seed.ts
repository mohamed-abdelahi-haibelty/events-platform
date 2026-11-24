import { sql } from "drizzle-orm";

import { connectAuditDatabase } from "./database";

const AUDIT_EVENTS = 2_000;
const AUDIT_REGISTRATIONS = 200_000;

async function main() {
  const { db, pool } = connectAuditDatabase(true);
  try {
    await db.transaction(async (tx) => {
      await tx.execute(sql`
        insert into "user" (
          id, email, email_verified, name, first_name, last_name, birth_date, phone,
          city_id, profile_completed_at, reminders_enabled
        )
        select gen_random_uuid()::text, 'launch-audit-' || n || '@example.test', true, 'Synthetic Participant',
          'Synthetic', 'Participant', '1990-01-01', '+22222123456',
          (select id::text from cities where slug = 'nouakchott'), now(), false
        from generate_series(0, 2005) as n
      `);
      await tx.execute(sql`
        insert into organizers (id, owner_user_id, slug, name, status)
        select gen_random_uuid(), id, 'launch-audit-organizer', 'Launch audit organizer', 'approved'
        from "user" where email = 'launch-audit-0@example.test'
      `);
      await tx.execute(sql`
        with times as (
          select n,
            case when n = 1 then now() + interval '2 days'
              when n = 2 then date_trunc('day', now()) + interval '1 hour'
              when n % 4 = 0 then now() + (n % 180 + 2) * interval '1 day'
              else now() - (n % 365 + 2) * interval '1 day'
            end as starts_at
          from generate_series(1, ${AUDIT_EVENTS}) as n
        )
        insert into events (
          id, slug, organizer_id, created_by, status, domain_id, city_id, event_type_id,
          starts_at, ends_at, cta_mode, capacity, registered_count, qr_enabled, published_at
        )
        select gen_random_uuid(), 'launch-audit-event-' || n,
          (select id from organizers where slug = 'launch-audit-organizer'),
          (select id from "user" where email = 'launch-audit-0@example.test'),
          'published', (select id from domains where slug = 'sante'),
          (select id from cities where slug = 'nouakchott'),
          (select id from event_types where slug = 'forum'), starts_at,
          starts_at + case when n = 2 then interval '22 hours' else interval '2 hours' end,
          'register', case when n = 1 then 300 end,
          case when n = 1 then 0 when n = 2 then 2000
            when n <= 1982 then 100 else 0 end,
          n = 2, now()
        from times
      `);
      await tx.execute(sql`
        insert into event_translations (id, event_id, locale, title, summary, description)
        select gen_random_uuid(), e.id, t.locale, t.title || ' ' || split_part(e.slug, '-', 4),
          t.title, t.title
        from events e cross join (values ('fr', 'Événement de mesure'), ('ar', 'فعالية اختبار')) t(locale, title)
        where e.slug like 'launch-audit-event-%'
      `);
      await tx.execute(sql`
        insert into event_days (id, event_id, day_date, starts_at, ends_at)
        select gen_random_uuid(), id, (starts_at at time zone 'Africa/Nouakchott')::date,
          starts_at, ends_at from events where slug like 'launch-audit-event-%'
      `);
      await tx.execute(sql`
        insert into registrations (
          id, event_id, user_id, shared_profile, consent_policy_version, consented_at,
          card_token, qr_nonce, created_by, created_at
        )
        select gen_random_uuid(), e.id, participant.id,
          jsonb_build_object('first_name', 'Synthetic', 'last_name', 'Participant'),
          'fixture', e.starts_at - interval '2 days',
          left(replace(gen_random_uuid()::text, '-', ''), 22),
          left(replace(gen_random_uuid()::text, '-', ''), 16),
          participant.id, e.starts_at - interval '2 days' + n * interval '1 second'
        from events e cross join lateral generate_series(1, e.registered_count) as n
        join "user" participant on participant.email = 'launch-audit-' || n || '@example.test'
        where e.slug like 'launch-audit-event-%'
      `);
      const { rows } = await tx.execute<{ events: number; registrations: number }>(sql`
        select count(*)::int as events, sum(registered_count)::int as registrations
        from events where slug like 'launch-audit-event-%'
      `);
      if (rows[0]?.events !== AUDIT_EVENTS || rows[0].registrations !== AUDIT_REGISTRATIONS)
        throw new Error("Unexpected event or registration count.");
    });
    await db.execute(sql`analyze`);
    console.info(`Seeded ${AUDIT_EVENTS} events and ${AUDIT_REGISTRATIONS} registrations.`);
  } finally {
    await pool.end();
  }
}

main().catch((error: unknown) => {
  const candidate = error as { code?: string; cause?: { code?: string; constraint?: string } };
  console.error(
    "Launch audit seed failed.",
    candidate.cause?.code ?? candidate.code ?? "",
    candidate.cause?.constraint ?? "",
  );
  process.exitCode = 1;
});
