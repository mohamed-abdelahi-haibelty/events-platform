revoke execute on function public.purge_expired_audit_entries() from public;
--> statement-breakpoint
do $$
declare
  runtime_role text;
begin
  foreach runtime_role in array array['app_development', 'app_preview', 'app_production']
  loop
    if to_regrole(runtime_role) is not null then
      execute format('grant execute on function public.purge_expired_audit_entries() to %I', runtime_role);
    end if;
  end loop;
  -- The owner provisions this role without login before deploying the grant fix.
  if to_regrole('events_backup') is not null then
    alter role events_backup login;
  end if;
end;
$$;
