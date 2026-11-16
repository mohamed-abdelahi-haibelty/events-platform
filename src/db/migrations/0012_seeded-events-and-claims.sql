CREATE TYPE "public"."event_claim_status" AS ENUM('pending', 'approved', 'rejected');--> statement-breakpoint
CREATE TABLE "event_claims" (
	"id" uuid PRIMARY KEY NOT NULL,
	"event_id" uuid NOT NULL,
	"organizer_id" uuid NOT NULL,
	"message" text NOT NULL,
	"evidence_public_id" text,
	"evidence_format" text,
	"status" "event_claim_status" DEFAULT 'pending' NOT NULL,
	"submitted_by" text NOT NULL,
	"decided_by" text,
	"decision_reason" text,
	"decided_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "event_claims_evidence_public_id_unique" UNIQUE("evidence_public_id"),
	CONSTRAINT "event_claims_message_check" CHECK (btrim("event_claims"."message") <> ''),
	CONSTRAINT "event_claims_evidence_check" CHECK (("event_claims"."evidence_public_id" is null) = ("event_claims"."evidence_format" is null)),
	CONSTRAINT "event_claims_decision_check" CHECK (("event_claims"."status" = 'pending') = ("event_claims"."decided_at" is null))
);
--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "organizer_name" text;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "organizer_website_url" text;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "contact_email" text;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "contact_phone" text;--> statement-breakpoint
ALTER TABLE "event_claims" ADD CONSTRAINT "event_claims_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_claims" ADD CONSTRAINT "event_claims_organizer_id_organizers_id_fk" FOREIGN KEY ("organizer_id") REFERENCES "public"."organizers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_claims" ADD CONSTRAINT "event_claims_submitted_by_user_id_fk" FOREIGN KEY ("submitted_by") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_claims" ADD CONSTRAINT "event_claims_decided_by_user_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "event_claims_pending_unique" ON "event_claims" USING btree ("event_id","organizer_id") WHERE "event_claims"."status" = 'pending';--> statement-breakpoint
CREATE UNIQUE INDEX "event_claims_approved_unique" ON "event_claims" USING btree ("event_id") WHERE "event_claims"."status" = 'approved';--> statement-breakpoint
CREATE INDEX "event_claims_event_idx" ON "event_claims" USING btree ("event_id","created_at");--> statement-breakpoint
CREATE INDEX "event_claims_organizer_idx" ON "event_claims" USING btree ("organizer_id","created_at");--> statement-breakpoint
CREATE INDEX "event_claims_status_created_idx" ON "event_claims" USING btree ("status","created_at","id");--> statement-breakpoint
CREATE INDEX "event_claims_submitted_by_idx" ON "event_claims" USING btree ("submitted_by");--> statement-breakpoint
CREATE INDEX "event_claims_decided_by_idx" ON "event_claims" USING btree ("decided_by");--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_contact_check" CHECK ("events"."cta_mode" <> 'contact' or "events"."organizer_id" is not null or "events"."contact_email" is not null or "events"."contact_phone" is not null);