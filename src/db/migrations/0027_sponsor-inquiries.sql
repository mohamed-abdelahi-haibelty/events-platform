CREATE TYPE "public"."sponsor_inquiry_status" AS ENUM('new', 'read', 'replied', 'archived');--> statement-breakpoint
CREATE TABLE "sponsor_inquiries" (
	"id" uuid PRIMARY KEY NOT NULL,
	"event_id" uuid NOT NULL,
	"name" text NOT NULL,
	"company" text NOT NULL,
	"email" text NOT NULL,
	"phone" text,
	"message" text NOT NULL,
	"status" "sponsor_inquiry_status" DEFAULT 'new' NOT NULL,
	"locale" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sponsor_inquiries_name_check" CHECK (char_length("sponsor_inquiries"."name") between 1 and 120),
	CONSTRAINT "sponsor_inquiries_company_check" CHECK (char_length("sponsor_inquiries"."company") between 1 and 160),
	CONSTRAINT "sponsor_inquiries_email_check" CHECK (char_length("sponsor_inquiries"."email") between 3 and 254),
	CONSTRAINT "sponsor_inquiries_message_check" CHECK (char_length("sponsor_inquiries"."message") between 20 and 2000),
	CONSTRAINT "sponsor_inquiries_locale_check" CHECK ("sponsor_inquiries"."locale" in ('fr', 'ar', 'en'))
);
--> statement-breakpoint
ALTER TABLE "sponsor_inquiries" ADD CONSTRAINT "sponsor_inquiries_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "sponsor_inquiries_event_created_idx" ON "sponsor_inquiries" USING btree ("event_id","created_at","id");--> statement-breakpoint
CREATE INDEX "sponsor_inquiries_event_new_idx" ON "sponsor_inquiries" USING btree ("event_id") WHERE "sponsor_inquiries"."status" = 'new';