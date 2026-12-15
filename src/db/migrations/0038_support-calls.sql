ALTER TYPE "public"."support_request_kind" ADD VALUE 'other';--> statement-breakpoint
ALTER TABLE "support_requests" DROP CONSTRAINT "support_requests_message_check";--> statement-breakpoint
ALTER TABLE "support_requests" ALTER COLUMN "message" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "support_requests" ADD CONSTRAINT "support_requests_message_check" CHECK ("support_requests"."message" is null or char_length("support_requests"."message") between 1 and 2000);