CREATE TYPE "public"."event_cta_mode" AS ENUM('register', 'external_link', 'contact', 'none');--> statement-breakpoint
CREATE TYPE "public"."event_entry_type" AS ENUM('free', 'paid');--> statement-breakpoint
CREATE TYPE "public"."event_status" AS ENUM('draft', 'submitted', 'published', 'rejected', 'cancelled', 'archived');--> statement-breakpoint
CREATE TYPE "public"."organizer_status" AS ENUM('pending', 'approved', 'rejected', 'suspended');--> statement-breakpoint
CREATE TABLE "event_days" (
	"id" uuid PRIMARY KEY NOT NULL,
	"event_id" uuid NOT NULL,
	"day_date" date NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"label" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "event_days_event_date_unique" UNIQUE("event_id","day_date"),
	CONSTRAINT "event_days_date_order_check" CHECK ("event_days"."ends_at" >= "event_days"."starts_at")
);
--> statement-breakpoint
CREATE TABLE "event_translations" (
	"id" uuid PRIMARY KEY NOT NULL,
	"event_id" uuid NOT NULL,
	"locale" text NOT NULL,
	"title" text NOT NULL,
	"summary" text,
	"description" text,
	"program" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"target_audience" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "event_translations_event_locale_unique" UNIQUE("event_id","locale"),
	CONSTRAINT "event_translations_locale_check" CHECK ("event_translations"."locale" in ('fr', 'ar', 'en')),
	CONSTRAINT "event_translations_title_check" CHECK (btrim("event_translations"."title") <> ''),
	CONSTRAINT "event_translations_program_check" CHECK (jsonb_typeof("event_translations"."program") = 'array')
);
--> statement-breakpoint
CREATE TABLE "events" (
	"id" uuid PRIMARY KEY NOT NULL,
	"slug" text NOT NULL,
	"organizer_id" uuid,
	"created_by" text NOT NULL,
	"source_label" text,
	"source_url" text,
	"status" "event_status" DEFAULT 'draft' NOT NULL,
	"moderation_reason" text,
	"domain_id" uuid,
	"event_type_id" uuid,
	"city_id" uuid,
	"venue_name" text,
	"venue_address" text,
	"latitude" double precision,
	"longitude" double precision,
	"timezone" text DEFAULT 'Africa/Nouakchott' NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"cover_public_id" text,
	"website_url" text,
	"entry_type" "event_entry_type" DEFAULT 'free' NOT NULL,
	"price_text" text,
	"capacity" integer,
	"registered_count" integer DEFAULT 0 NOT NULL,
	"show_registered_count" boolean DEFAULT false NOT NULL,
	"registration_opens_at" timestamp with time zone,
	"registration_closes_at" timestamp with time zone,
	"cta_mode" "event_cta_mode" DEFAULT 'register' NOT NULL,
	"cta_url" text,
	"seeking_sponsors" boolean DEFAULT false NOT NULL,
	"sponsor_contact_name" text,
	"sponsor_contact_email" text,
	"qr_enabled" boolean DEFAULT false NOT NULL,
	"card_template_id" uuid,
	"published_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "events_slug_unique" UNIQUE("slug"),
	CONSTRAINT "events_slug_check" CHECK ("events"."slug" ~ '^[[:alnum:]]+(-[[:alnum:]]+)*$'),
	CONSTRAINT "events_paid_capacity_check" CHECK ("events"."entry_type" <> 'paid' or "events"."capacity" is not null),
	CONSTRAINT "events_capacity_positive_check" CHECK ("events"."capacity" > 0),
	CONSTRAINT "events_count_nonnegative_check" CHECK ("events"."registered_count" >= 0),
	CONSTRAINT "events_count_capacity_check" CHECK ("events"."capacity" is null or "events"."registered_count" <= "events"."capacity"),
	CONSTRAINT "events_date_order_check" CHECK ("events"."ends_at" >= "events"."starts_at"),
	CONSTRAINT "events_registration_end_check" CHECK ("events"."registration_closes_at" <= "events"."ends_at"),
	CONSTRAINT "events_registration_order_check" CHECK ("events"."registration_opens_at" <= coalesce("events"."registration_closes_at", "events"."starts_at")),
	CONSTRAINT "events_cta_url_check" CHECK ("events"."cta_mode" <> 'external_link' or ("events"."cta_url" is not null and btrim("events"."cta_url") <> '')),
	CONSTRAINT "events_source_check" CHECK ("events"."organizer_id" is not null or ("events"."source_label" is not null and btrim("events"."source_label") <> ''))
);
--> statement-breakpoint
CREATE TABLE "organizers" (
	"id" uuid PRIMARY KEY NOT NULL,
	"owner_user_id" text NOT NULL,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"logo_public_id" text,
	"website_url" text,
	"description" text,
	"contact_name" text,
	"contact_email" text,
	"contact_phone" text,
	"status" "organizer_status" DEFAULT 'pending' NOT NULL,
	"decision_reason" text,
	"reviewed_by" text,
	"reviewed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "organizers_owner_user_id_unique" UNIQUE("owner_user_id"),
	CONSTRAINT "organizers_slug_unique" UNIQUE("slug"),
	CONSTRAINT "organizers_name_check" CHECK (btrim("organizers"."name") <> ''),
	CONSTRAINT "organizers_slug_check" CHECK ("organizers"."slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$')
);
--> statement-breakpoint
ALTER TABLE "event_days" ADD CONSTRAINT "event_days_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_translations" ADD CONSTRAINT "event_translations_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_organizer_id_organizers_id_fk" FOREIGN KEY ("organizer_id") REFERENCES "public"."organizers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_domain_id_domains_id_fk" FOREIGN KEY ("domain_id") REFERENCES "public"."domains"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_event_type_id_event_types_id_fk" FOREIGN KEY ("event_type_id") REFERENCES "public"."event_types"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_city_id_cities_id_fk" FOREIGN KEY ("city_id") REFERENCES "public"."cities"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "organizers" ADD CONSTRAINT "organizers_owner_user_id_user_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "organizers" ADD CONSTRAINT "organizers_reviewed_by_user_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "events_organizer_status_idx" ON "events" USING btree ("organizer_id","status","id");--> statement-breakpoint
CREATE INDEX "events_created_by_idx" ON "events" USING btree ("created_by");--> statement-breakpoint
CREATE INDEX "events_status_starts_idx" ON "events" USING btree ("status","starts_at","id");--> statement-breakpoint
CREATE INDEX "events_domain_starts_idx" ON "events" USING btree ("domain_id","starts_at","id");--> statement-breakpoint
CREATE INDEX "events_type_starts_idx" ON "events" USING btree ("event_type_id","starts_at","id");--> statement-breakpoint
CREATE INDEX "events_city_starts_idx" ON "events" USING btree ("city_id","starts_at","id");--> statement-breakpoint
CREATE INDEX "events_card_template_idx" ON "events" USING btree ("card_template_id");--> statement-breakpoint
CREATE INDEX "organizers_reviewed_by_idx" ON "organizers" USING btree ("reviewed_by");--> statement-breakpoint
CREATE INDEX "organizers_status_created_idx" ON "organizers" USING btree ("status","created_at","id");--> statement-breakpoint
-- Publication history protects URLs even after cancellation or archival.
CREATE FUNCTION public.preserve_event_publication() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.published_at IS NOT NULL THEN
    IF NEW.slug IS DISTINCT FROM OLD.slug OR NEW.published_at IS DISTINCT FROM OLD.published_at THEN
      RAISE EXCEPTION 'published event identity is immutable' USING ERRCODE = '23514', CONSTRAINT = 'events_publication_immutable';
    END IF;
  END IF;
  IF NEW.status = 'published' AND NEW.published_at IS NULL THEN
    NEW.published_at := CURRENT_TIMESTAMP;
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER events_preserve_publication BEFORE INSERT OR UPDATE ON public.events
FOR EACH ROW EXECUTE FUNCTION public.preserve_event_publication();
--> statement-breakpoint
-- Deferred checks allow a parent and its children to be created in one transaction.
CREATE FUNCTION public.check_event_children(event_uuid uuid) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  -- Serialize child removal against edits of the same event.
  PERFORM id FROM public.events WHERE id = event_uuid FOR UPDATE;
  IF FOUND THEN
    IF NOT EXISTS (SELECT 1 FROM public.event_translations WHERE event_id = event_uuid) THEN
      RAISE EXCEPTION 'event requires a translation' USING ERRCODE = '23514', CONSTRAINT = 'events_translation_required';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.event_days WHERE event_id = event_uuid) THEN
      RAISE EXCEPTION 'event requires a day' USING ERRCODE = '23514', CONSTRAINT = 'events_day_required';
    END IF;
  END IF;
END;
$$;
--> statement-breakpoint
CREATE FUNCTION public.enforce_event_children() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_TABLE_NAME = 'events' THEN
    PERFORM public.check_event_children(NEW.id);
  ELSE
    IF TG_OP <> 'INSERT' THEN PERFORM public.check_event_children(OLD.event_id); END IF;
    IF TG_OP <> 'DELETE' THEN PERFORM public.check_event_children(NEW.event_id); END IF;
  END IF;
  RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER events_children_required AFTER INSERT OR UPDATE ON public.events
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.enforce_event_children();
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER translations_event_required AFTER INSERT OR UPDATE OR DELETE ON public.event_translations
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.enforce_event_children();
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER days_event_required AFTER INSERT OR UPDATE OR DELETE ON public.event_days
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.enforce_event_children();
