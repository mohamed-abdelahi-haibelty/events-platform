CREATE TYPE "public"."support_contact_method" AS ENUM('email', 'phone');--> statement-breakpoint
CREATE TYPE "public"."support_request_kind" AS ENUM('communication', 'organization', 'sponsorship');--> statement-breakpoint
CREATE TYPE "public"."support_request_status" AS ENUM('new', 'contacted', 'proposal_sent', 'won', 'lost', 'closed');--> statement-breakpoint
CREATE TABLE "support_requests" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organizer_id" uuid NOT NULL,
	"event_id" uuid,
	"requester_id" text,
	"kind" "support_request_kind" NOT NULL,
	"message" text NOT NULL,
	"contact_method" "support_contact_method" NOT NULL,
	"contact_value" text NOT NULL,
	"preferred_time" text,
	"status" "support_request_status" DEFAULT 'new' NOT NULL,
	"assignee_id" text,
	"internal_notes" text,
	"public_note" text,
	"public_note_at" timestamp with time zone,
	"follow_up_on" date,
	"locale" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "support_requests_message_check" CHECK (char_length("support_requests"."message") between 20 and 2000),
	CONSTRAINT "support_requests_contact_check" CHECK (char_length("support_requests"."contact_value") between 3 and 254),
	CONSTRAINT "support_requests_preferred_time_check" CHECK ("support_requests"."preferred_time" is null or char_length("support_requests"."preferred_time") between 1 and 120),
	CONSTRAINT "support_requests_internal_notes_check" CHECK ("support_requests"."internal_notes" is null or char_length("support_requests"."internal_notes") <= 4000),
	CONSTRAINT "support_requests_public_note_check" CHECK ("support_requests"."public_note" is null or char_length("support_requests"."public_note") <= 2000),
	CONSTRAINT "support_requests_locale_check" CHECK ("support_requests"."locale" in ('fr', 'ar', 'en'))
);
--> statement-breakpoint
ALTER TABLE "support_requests" ADD CONSTRAINT "support_requests_organizer_id_organizers_id_fk" FOREIGN KEY ("organizer_id") REFERENCES "public"."organizers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "support_requests" ADD CONSTRAINT "support_requests_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "support_requests" ADD CONSTRAINT "support_requests_requester_id_user_id_fk" FOREIGN KEY ("requester_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "support_requests" ADD CONSTRAINT "support_requests_assignee_id_user_id_fk" FOREIGN KEY ("assignee_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "support_requests_organizer_created_idx" ON "support_requests" USING btree ("organizer_id","created_at","id");--> statement-breakpoint
CREATE INDEX "support_requests_status_created_idx" ON "support_requests" USING btree ("status","created_at","id");--> statement-breakpoint
CREATE INDEX "support_requests_follow_up_idx" ON "support_requests" USING btree ("follow_up_on") WHERE "support_requests"."status" in ('new', 'contacted', 'proposal_sent');