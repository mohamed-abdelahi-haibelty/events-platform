CREATE TYPE "public"."check_in_method" AS ENUM('qr', 'manual', 'walk_in');--> statement-breakpoint
CREATE TABLE "check_ins" (
	"id" uuid PRIMARY KEY NOT NULL,
	"registration_id" uuid NOT NULL,
	"event_day_id" uuid NOT NULL,
	"method" "check_in_method" NOT NULL,
	"checked_in_by" text NOT NULL,
	"checked_in_at" timestamp with time zone NOT NULL,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	"device_id" text,
	"client_uuid" uuid NOT NULL,
	"removed_at" timestamp with time zone,
	"removed_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "check_ins_client_uuid_unique" UNIQUE("client_uuid"),
	CONSTRAINT "check_ins_removed_check" CHECK (("check_ins"."removed_at" is null) = ("check_ins"."removed_by" is null))
);
--> statement-breakpoint
ALTER TABLE "check_ins" ADD CONSTRAINT "check_ins_registration_id_registrations_id_fk" FOREIGN KEY ("registration_id") REFERENCES "public"."registrations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "check_ins" ADD CONSTRAINT "check_ins_event_day_id_event_days_id_fk" FOREIGN KEY ("event_day_id") REFERENCES "public"."event_days"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "check_ins" ADD CONSTRAINT "check_ins_checked_in_by_user_id_fk" FOREIGN KEY ("checked_in_by") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "check_ins" ADD CONSTRAINT "check_ins_removed_by_user_id_fk" FOREIGN KEY ("removed_by") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "check_ins_registration_day_unique" ON "check_ins" USING btree ("registration_id","event_day_id") WHERE "check_ins"."removed_at" is null;--> statement-breakpoint
CREATE INDEX "check_ins_day_idx" ON "check_ins" USING btree ("event_day_id","checked_in_at");--> statement-breakpoint
CREATE INDEX "check_ins_checked_in_by_idx" ON "check_ins" USING btree ("checked_in_by");