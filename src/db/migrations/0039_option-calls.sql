CREATE TYPE "public"."option_call_outcome" AS ENUM('no_answer', 'call_back', 'awaiting_payment', 'note');--> statement-breakpoint
CREATE TABLE "option_request_calls" (
	"id" uuid PRIMARY KEY NOT NULL,
	"option_request_id" uuid NOT NULL,
	"author_id" text NOT NULL,
	"outcome" "option_call_outcome" NOT NULL,
	"note" text,
	"follow_up_on" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "option_request_calls_note_check" CHECK ("option_request_calls"."note" is null or char_length("option_request_calls"."note") between 1 and 1000)
);
--> statement-breakpoint
ALTER TABLE "option_requests" ADD COLUMN "last_call_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "option_requests" ADD COLUMN "last_call_outcome" "option_call_outcome";--> statement-breakpoint
ALTER TABLE "option_requests" ADD COLUMN "follow_up_on" date;--> statement-breakpoint
ALTER TABLE "option_request_calls" ADD CONSTRAINT "option_request_calls_option_request_id_option_requests_id_fk" FOREIGN KEY ("option_request_id") REFERENCES "public"."option_requests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "option_request_calls" ADD CONSTRAINT "option_request_calls_author_id_user_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "option_request_calls_request_idx" ON "option_request_calls" USING btree ("option_request_id","created_at");--> statement-breakpoint
CREATE INDEX "option_request_calls_author_idx" ON "option_request_calls" USING btree ("author_id");