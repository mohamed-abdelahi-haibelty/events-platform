CREATE TYPE "public"."registration_source" AS ENUM('online', 'walk_in');--> statement-breakpoint
CREATE TYPE "public"."registration_status" AS ENUM('confirmed', 'cancelled');--> statement-breakpoint
CREATE TABLE "registrations" (
	"id" uuid PRIMARY KEY NOT NULL,
	"event_id" uuid NOT NULL,
	"user_id" text,
	"status" "registration_status" DEFAULT 'confirmed' NOT NULL,
	"source" "registration_source" DEFAULT 'online' NOT NULL,
	"shared_profile" jsonb NOT NULL,
	"answers" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"consent_policy_version" text,
	"consented_at" timestamp with time zone,
	"card_token" text NOT NULL,
	"qr_nonce" text NOT NULL,
	"cancelled_at" timestamp with time zone,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "registrations_card_token_unique" UNIQUE("card_token"),
	CONSTRAINT "registrations_online_check" CHECK ("registrations"."source" <> 'online' or ("registrations"."user_id" is not null and "registrations"."consent_policy_version" is not null and "registrations"."consented_at" is not null)),
	CONSTRAINT "registrations_cancelled_check" CHECK (("registrations"."status" = 'cancelled') = ("registrations"."cancelled_at" is not null)),
	CONSTRAINT "registrations_json_check" CHECK (jsonb_typeof("registrations"."shared_profile") = 'object' and jsonb_typeof("registrations"."answers") = 'object'),
	CONSTRAINT "registrations_token_check" CHECK (btrim("registrations"."card_token") <> '' and btrim("registrations"."qr_nonce") <> '')
);
--> statement-breakpoint
ALTER TABLE "registrations" ADD CONSTRAINT "registrations_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "registrations" ADD CONSTRAINT "registrations_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "registrations" ADD CONSTRAINT "registrations_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "registrations_event_user_confirmed_unique" ON "registrations" USING btree ("event_id","user_id") WHERE "registrations"."status" = 'confirmed' and "registrations"."user_id" is not null;--> statement-breakpoint
CREATE INDEX "registrations_event_status_idx" ON "registrations" USING btree ("event_id","status");--> statement-breakpoint
CREATE INDEX "registrations_user_created_idx" ON "registrations" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "registrations_created_by_idx" ON "registrations" USING btree ("created_by");--> statement-breakpoint
CREATE INDEX "registrations_search_idx" ON "registrations" USING gin (lower(coalesce("shared_profile" ->> 'first_name', '') || ' ' || coalesce("shared_profile" ->> 'last_name', '') || ' ' || coalesce("shared_profile" ->> 'phone', '')) gin_trgm_ops);