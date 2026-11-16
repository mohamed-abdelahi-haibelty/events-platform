ALTER TABLE "events" ADD COLUMN "content_locale" text DEFAULT 'fr' NOT NULL;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "submitted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "recheck_requested_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "is_online" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_content_locale_check" CHECK ("events"."content_locale" in ('fr', 'ar', 'en'));