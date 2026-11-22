CREATE TYPE "public"."data_request_channel" AS ENUM('account', 'email', 'phone');--> statement-breakpoint
CREATE TYPE "public"."data_request_kind" AS ENUM('access', 'rectification', 'deletion');--> statement-breakpoint
CREATE TYPE "public"."data_request_status" AS ENUM('open', 'in_progress', 'closed');--> statement-breakpoint
CREATE TABLE "data_requests" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"kind" "data_request_kind" NOT NULL,
	"status" "data_request_status" DEFAULT 'open' NOT NULL,
	"channel" "data_request_channel" DEFAULT 'account' NOT NULL,
	"details" text,
	"manual_review" boolean DEFAULT false NOT NULL,
	"due_at" timestamp with time zone NOT NULL,
	"closed_at" timestamp with time zone,
	"handled_by" text,
	"resolution_note" text,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "data_requests_closed_check" CHECK (("data_requests"."status" = 'closed') = ("data_requests"."closed_at" is not null)),
	CONSTRAINT "data_requests_details_check" CHECK ("data_requests"."details" is null or char_length("data_requests"."details") between 1 and 2000),
	CONSTRAINT "data_requests_note_check" CHECK ("data_requests"."resolution_note" is null or char_length("data_requests"."resolution_note") between 1 and 2000)
);
--> statement-breakpoint
ALTER TABLE "data_requests" ADD CONSTRAINT "data_requests_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "data_requests" ADD CONSTRAINT "data_requests_handled_by_user_id_fk" FOREIGN KEY ("handled_by") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "data_requests" ADD CONSTRAINT "data_requests_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "data_requests_status_due_idx" ON "data_requests" USING btree ("status","due_at","id");--> statement-breakpoint
CREATE INDEX "data_requests_user_created_idx" ON "data_requests" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "data_requests_open_deletion_unique" ON "data_requests" USING btree ("user_id") WHERE "data_requests"."kind" = 'deletion' and "data_requests"."status" <> 'closed';