CREATE TABLE "card_template_resends" (
	"event_id" uuid PRIMARY KEY NOT NULL,
	"requested_at" timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
	"cursor" uuid,
	"completed_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "card_template_resends" ADD CONSTRAINT "card_template_resends_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "card_template_resends_pending_idx" ON "card_template_resends" USING btree ("requested_at","event_id") WHERE "card_template_resends"."completed_at" is null;