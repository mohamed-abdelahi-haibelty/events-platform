CREATE TYPE "public"."option_actor_role" AS ENUM('organizer', 'admin');--> statement-breakpoint
CREATE TYPE "public"."option_request_status" AS ENUM('requested', 'quoted', 'accepted', 'paid', 'active', 'declined', 'cancelled', 'deactivated');--> statement-breakpoint
CREATE TYPE "public"."paid_option" AS ENUM('qr_scan', 'custom_card');--> statement-breakpoint
CREATE TABLE "option_request_events" (
	"id" uuid PRIMARY KEY NOT NULL,
	"option_request_id" uuid NOT NULL,
	"from_status" "option_request_status",
	"to_status" "option_request_status" NOT NULL,
	"actor_id" text NOT NULL,
	"actor_role" "option_actor_role" NOT NULL,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "option_requests" (
	"id" uuid PRIMARY KEY NOT NULL,
	"event_id" uuid NOT NULL,
	"option" "paid_option" NOT NULL,
	"status" "option_request_status" DEFAULT 'requested' NOT NULL,
	"request_note" text,
	"quote_amount" integer,
	"quote_currency" text,
	"quote_valid_until" date,
	"quote_note" text,
	"quoted_at" timestamp with time zone,
	"payment_date" date,
	"payment_method" text,
	"invoice_number" text,
	"invoice_public_id" text,
	"invoice_format" text,
	"paid_at" timestamp with time zone,
	"activated_at" timestamp with time zone,
	"closed_at" timestamp with time zone,
	"closing_reason" text,
	"requested_by" text NOT NULL,
	"handled_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "option_requests_invoice_public_id_unique" UNIQUE("invoice_public_id"),
	CONSTRAINT "option_requests_quote_check" CHECK (("option_requests"."quote_amount" is null) = ("option_requests"."quote_currency" is null) and ("option_requests"."quote_amount" is null or "option_requests"."quote_amount" > 0) and ("option_requests"."quote_currency" is null or "option_requests"."quote_currency" ~ '^[A-Z]{3}$')),
	CONSTRAINT "option_requests_quoted_check" CHECK ("option_requests"."status" not in ('quoted', 'accepted', 'paid', 'active') or "option_requests"."quote_amount" is not null),
	CONSTRAINT "option_requests_payment_check" CHECK ("option_requests"."status" not in ('paid', 'active', 'deactivated') or ("option_requests"."invoice_number" is not null and btrim("option_requests"."invoice_number") <> '' and "option_requests"."payment_date" is not null)),
	CONSTRAINT "option_requests_invoice_file_check" CHECK (("option_requests"."invoice_public_id" is null) = ("option_requests"."invoice_format" is null))
);
--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "custom_card_enabled" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "option_request_events" ADD CONSTRAINT "option_request_events_option_request_id_option_requests_id_fk" FOREIGN KEY ("option_request_id") REFERENCES "public"."option_requests"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "option_request_events" ADD CONSTRAINT "option_request_events_actor_id_user_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "option_requests" ADD CONSTRAINT "option_requests_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "option_requests" ADD CONSTRAINT "option_requests_requested_by_user_id_fk" FOREIGN KEY ("requested_by") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "option_requests" ADD CONSTRAINT "option_requests_handled_by_user_id_fk" FOREIGN KEY ("handled_by") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "option_request_events_request_idx" ON "option_request_events" USING btree ("option_request_id","created_at");--> statement-breakpoint
CREATE INDEX "option_request_events_actor_idx" ON "option_request_events" USING btree ("actor_id");--> statement-breakpoint
CREATE UNIQUE INDEX "option_requests_open_unique" ON "option_requests" USING btree ("event_id","option") WHERE "option_requests"."status" in ('requested', 'quoted', 'accepted', 'paid', 'active');--> statement-breakpoint
CREATE INDEX "option_requests_event_idx" ON "option_requests" USING btree ("event_id","created_at");--> statement-breakpoint
CREATE INDEX "option_requests_status_created_idx" ON "option_requests" USING btree ("status","created_at","id");--> statement-breakpoint
CREATE INDEX "option_requests_requested_by_idx" ON "option_requests" USING btree ("requested_by");--> statement-breakpoint
CREATE INDEX "option_requests_handled_by_idx" ON "option_requests" USING btree ("handled_by");