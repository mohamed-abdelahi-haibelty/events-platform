ALTER TABLE "cities" ADD COLUMN "was_used" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "cities" ADD COLUMN "is_deleted" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "domains" ADD COLUMN "was_used" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "domains" ADD COLUMN "is_deleted" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "event_types" ADD COLUMN "was_used" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "event_types" ADD COLUMN "is_deleted" boolean DEFAULT false NOT NULL;--> statement-breakpoint
-- Historical references that were removed were not tracked. Protect existing slugs.
update "domains" set "was_used" = true;
--> statement-breakpoint
update "event_types" set "was_used" = true;
--> statement-breakpoint
update "cities" set "was_used" = true;
--> statement-breakpoint
create function public.record_taxonomy_use() returns trigger
language plpgsql set search_path = pg_catalog, public as $$
declare
  reference text;
  matched integer;
  argument integer;
begin
  for argument in 0..TG_NARGS - 1 by 2 loop
    reference := to_jsonb(new) ->> TG_ARGV[argument];
    if reference is null then continue; end if;
    if TG_OP = 'UPDATE' then
      if reference is not distinct from (to_jsonb(old) ->> TG_ARGV[argument]) then
        continue;
      end if;
    end if;
    execute format(
      'select 1 from public.%I where id = $1::uuid and was_used and not is_deleted and merged_into_id is null for key share',
      TG_ARGV[argument + 1]
    ) into matched using reference;
    if matched is null then
      execute format(
        'update public.%I set was_used = true where id = $1::uuid and not is_deleted and merged_into_id is null returning 1',
        TG_ARGV[argument + 1]
      ) into matched using reference;
    end if;
    if matched is null then
      raise foreign_key_violation using message = 'Taxonomy entry is unavailable';
    end if;
  end loop;
  return new;
end;
$$;
--> statement-breakpoint
create trigger events_record_taxonomy_use
before insert or update of domain_id, event_type_id, city_id on public.events
for each row execute function public.record_taxonomy_use('domain_id', 'domains', 'event_type_id', 'event_types', 'city_id', 'cities');
--> statement-breakpoint
create trigger interests_record_taxonomy_use
before insert or update of domain_id on public.user_interests
for each row execute function public.record_taxonomy_use('domain_id', 'domains');
--> statement-breakpoint
create trigger organizers_record_taxonomy_use
before insert or update of city_id on public.organizers
for each row execute function public.record_taxonomy_use('city_id', 'cities');
--> statement-breakpoint
create trigger profiles_record_taxonomy_use
before insert or update of city_id on public."user"
for each row execute function public.record_taxonomy_use('city_id', 'cities');
