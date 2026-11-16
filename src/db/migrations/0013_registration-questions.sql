CREATE TYPE "public"."event_profile_field" AS ENUM('email', 'phone', 'city', 'birth_date');--> statement-breakpoint
CREATE TYPE "public"."event_question_kind" AS ENUM('profile', 'short_text', 'long_text', 'single_choice', 'multiple_choice');--> statement-breakpoint
CREATE TABLE "event_questions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"event_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"kind" "event_question_kind" NOT NULL,
	"profile_field" "event_profile_field",
	"label" jsonb,
	"help_text" jsonb,
	"options" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"is_required" boolean DEFAULT false NOT NULL,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "event_questions_profile_check" CHECK (("event_questions"."kind" = 'profile') = ("event_questions"."profile_field" is not null)),
	CONSTRAINT "event_questions_label_check" CHECK ("event_questions"."kind" = 'profile' or "event_questions"."label" is not null),
	CONSTRAINT "event_questions_options_check" CHECK (jsonb_typeof("event_questions"."options") = 'array'),
	CONSTRAINT "event_questions_profile_archive_check" CHECK ("event_questions"."kind" <> 'profile' or "event_questions"."archived_at" is null),
	CONSTRAINT "event_questions_position_check" CHECK ("event_questions"."position" >= 0)
);
--> statement-breakpoint
ALTER TABLE "event_questions" ADD CONSTRAINT "event_questions_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "event_questions_event_idx" ON "event_questions" USING btree ("event_id","position");--> statement-breakpoint
CREATE UNIQUE INDEX "event_questions_profile_unique" ON "event_questions" USING btree ("event_id","profile_field") WHERE "event_questions"."profile_field" is not null;