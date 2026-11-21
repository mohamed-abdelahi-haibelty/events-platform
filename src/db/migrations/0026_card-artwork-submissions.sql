CREATE TYPE "public"."card_artwork_kind" AS ENUM('artwork', 'brief');--> statement-breakpoint
CREATE TYPE "public"."card_artwork_status" AS ENUM('submitted', 'in_progress', 'template_ready', 'withdrawn');--> statement-breakpoint
CREATE TABLE "card_artwork_submissions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"event_id" uuid NOT NULL,
	"organizer_id" uuid NOT NULL,
	"kind" "card_artwork_kind" NOT NULL,
	"artwork_public_id" text,
	"width" integer,
	"height" integer,
	"bytes" integer,
	"format" text,
	"check_result" jsonb,
	"confirmations" jsonb,
	"proposed_config" jsonb,
	"brief" jsonb,
	"status" "card_artwork_status" DEFAULT 'submitted' NOT NULL,
	"template_id" uuid,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "card_artwork_submissions_kind_check" CHECK (("card_artwork_submissions"."kind" = 'artwork') = ("card_artwork_submissions"."artwork_public_id" is not null and "card_artwork_submissions"."width" is not null and "card_artwork_submissions"."height" is not null and "card_artwork_submissions"."bytes" is not null and "card_artwork_submissions"."format" is not null and "card_artwork_submissions"."check_result" is not null and "card_artwork_submissions"."confirmations" is not null and "card_artwork_submissions"."proposed_config" is not null)
        and ("card_artwork_submissions"."kind" = 'brief') = ("card_artwork_submissions"."brief" is not null)),
	CONSTRAINT "card_artwork_submissions_template_check" CHECK ("card_artwork_submissions"."status" not in ('in_progress', 'template_ready') or "card_artwork_submissions"."template_id" is not null)
);
--> statement-breakpoint
ALTER TABLE "card_artwork_submissions" ADD CONSTRAINT "card_artwork_submissions_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "card_artwork_submissions" ADD CONSTRAINT "card_artwork_submissions_organizer_id_organizers_id_fk" FOREIGN KEY ("organizer_id") REFERENCES "public"."organizers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "card_artwork_submissions" ADD CONSTRAINT "card_artwork_submissions_template_id_card_templates_id_fk" FOREIGN KEY ("template_id") REFERENCES "public"."card_templates"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "card_artwork_submissions" ADD CONSTRAINT "card_artwork_submissions_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "card_artwork_submissions_open_unique" ON "card_artwork_submissions" USING btree ("event_id") WHERE "card_artwork_submissions"."status" in ('submitted', 'in_progress');--> statement-breakpoint
CREATE INDEX "card_artwork_submissions_event_idx" ON "card_artwork_submissions" USING btree ("event_id","created_at");--> statement-breakpoint
CREATE INDEX "card_artwork_submissions_status_idx" ON "card_artwork_submissions" USING btree ("status","id");--> statement-breakpoint
CREATE INDEX "card_artwork_submissions_organizer_idx" ON "card_artwork_submissions" USING btree ("organizer_id");--> statement-breakpoint
CREATE INDEX "card_artwork_submissions_template_idx" ON "card_artwork_submissions" USING btree ("template_id");--> statement-breakpoint
CREATE INDEX "card_artwork_submissions_created_by_idx" ON "card_artwork_submissions" USING btree ("created_by");--> statement-breakpoint
CREATE INDEX "card_artwork_submissions_artwork_idx" ON "card_artwork_submissions" USING btree ("artwork_public_id");