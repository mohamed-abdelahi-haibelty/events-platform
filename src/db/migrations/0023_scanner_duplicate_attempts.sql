CREATE TABLE "check_in_duplicates" (
	"id" uuid PRIMARY KEY NOT NULL,
	"winning_check_in_id" uuid NOT NULL,
	"registration_id" uuid NOT NULL,
	"event_day_id" uuid NOT NULL,
	"method" "check_in_method" NOT NULL,
	"checked_in_by" text NOT NULL,
	"checked_in_at" timestamp with time zone NOT NULL,
	"received_at" timestamp with time zone NOT NULL,
	"device_id" text,
	"client_uuid" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "check_in_duplicates_client_uuid_unique" UNIQUE("client_uuid")
);
--> statement-breakpoint
ALTER TABLE "check_in_duplicates" ADD CONSTRAINT "check_in_duplicates_winning_check_in_id_check_ins_id_fk" FOREIGN KEY ("winning_check_in_id") REFERENCES "public"."check_ins"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "check_in_duplicates" ADD CONSTRAINT "check_in_duplicates_registration_id_registrations_id_fk" FOREIGN KEY ("registration_id") REFERENCES "public"."registrations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "check_in_duplicates" ADD CONSTRAINT "check_in_duplicates_event_day_id_event_days_id_fk" FOREIGN KEY ("event_day_id") REFERENCES "public"."event_days"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "check_in_duplicates" ADD CONSTRAINT "check_in_duplicates_checked_in_by_user_id_fk" FOREIGN KEY ("checked_in_by") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "check_in_duplicates_day_idx" ON "check_in_duplicates" USING btree ("event_day_id");--> statement-breakpoint
CREATE INDEX "check_in_duplicates_registration_idx" ON "check_in_duplicates" USING btree ("registration_id");--> statement-breakpoint
CREATE INDEX "check_in_duplicates_winner_idx" ON "check_in_duplicates" USING btree ("winning_check_in_id");--> statement-breakpoint
CREATE INDEX "check_in_duplicates_actor_idx" ON "check_in_duplicates" USING btree ("checked_in_by");