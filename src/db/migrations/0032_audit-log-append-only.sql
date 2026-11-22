CREATE INDEX "audit_log_action_created_idx" ON "audit_log" USING btree ("action","created_at");--> statement-breakpoint
create function public.audit_log_append_only() returns trigger
language plpgsql set search_path = pg_catalog, pg_temp as $$
begin
  if TG_OP = 'DELETE'
    and current_user = (select pg_get_userbyid(relowner) from pg_class where oid = TG_RELID)
    and current_setting('events.audit_retention', true) = 'on'
    and old.created_at < now() - interval '2 years'
  then
    return old;
  end if;
  raise exception 'audit_log is append-only' using errcode = '42501';
end;
$$;
--> statement-breakpoint
create trigger audit_log_append_only
before update or delete on public.audit_log
for each row execute function public.audit_log_append_only();
--> statement-breakpoint
create trigger audit_log_no_truncate
before truncate on public.audit_log
for each statement execute function public.audit_log_append_only();
--> statement-breakpoint
-- Runs as the migration owner. The transaction setting is restored on function exit.
-- Callers cannot supply an age or batch size.
create function public.purge_expired_audit_entries() returns integer
language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  previous_retention text := current_setting('events.audit_retention', true);
  deleted_count integer;
begin
  -- Neon restricts function-level SET on custom parameters.
  perform set_config('events.audit_retention', 'on', true);
  with expired as (
    select id from public.audit_log
    where created_at < now() - interval '2 years'
    order by created_at, id
    limit 1000
    for update skip locked
  ), deleted as (
    delete from public.audit_log a using expired e where a.id = e.id returning a.id
  )
  select count(*)::integer into deleted_count from deleted;
  perform set_config('events.audit_retention', coalesce(previous_retention, ''), true);
  return deleted_count;
end;
$$;
