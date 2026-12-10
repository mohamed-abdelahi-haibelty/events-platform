CREATE TYPE "public"."organizer_name_request_status" AS ENUM('pending', 'approved', 'refused');--> statement-breakpoint
CREATE TABLE "organizer_name_requests" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organizer_id" uuid NOT NULL,
	"name" text NOT NULL,
	"reason" text NOT NULL,
	"status" "organizer_name_request_status" DEFAULT 'pending' NOT NULL,
	"decision_reason" text,
	"requested_by" text NOT NULL,
	"decided_by" text,
	"decided_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "organizer_name_requests_name_check" CHECK (btrim("organizer_name_requests"."name") <> ''),
	CONSTRAINT "organizer_name_requests_reason_check" CHECK (btrim("organizer_name_requests"."reason") <> ''),
	CONSTRAINT "organizer_name_requests_decision_check" CHECK (("organizer_name_requests"."status" = 'pending') = ("organizer_name_requests"."decided_at" is null) and ("organizer_name_requests"."status" <> 'refused' or "organizer_name_requests"."decision_reason" is not null))
);
--> statement-breakpoint
ALTER TABLE "organizer_name_requests" ADD CONSTRAINT "organizer_name_requests_organizer_id_organizers_id_fk" FOREIGN KEY ("organizer_id") REFERENCES "public"."organizers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "organizer_name_requests" ADD CONSTRAINT "organizer_name_requests_requested_by_user_id_fk" FOREIGN KEY ("requested_by") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "organizer_name_requests" ADD CONSTRAINT "organizer_name_requests_decided_by_user_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "organizer_name_requests_one_pending_idx" ON "organizer_name_requests" USING btree ("organizer_id") WHERE "organizer_name_requests"."status" = 'pending';--> statement-breakpoint
CREATE INDEX "organizer_name_requests_organizer_idx" ON "organizer_name_requests" USING btree ("organizer_id","created_at");--> statement-breakpoint
CREATE INDEX "organizer_name_requests_status_idx" ON "organizer_name_requests" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "organizer_name_requests_requested_by_idx" ON "organizer_name_requests" USING btree ("requested_by");--> statement-breakpoint
CREATE INDEX "organizer_name_requests_decided_by_idx" ON "organizer_name_requests" USING btree ("decided_by");