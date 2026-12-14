ALTER TABLE "option_requests" DROP CONSTRAINT "option_requests_quoted_check";--> statement-breakpoint
ALTER TABLE "option_requests" DROP CONSTRAINT "option_requests_payment_check";--> statement-breakpoint
ALTER TABLE "option_requests" ADD COLUMN "callback_phone" text;--> statement-breakpoint
ALTER TABLE "option_requests" ADD CONSTRAINT "option_requests_invoice_number_check" CHECK ("option_requests"."invoice_number" is null or btrim("option_requests"."invoice_number") <> '');