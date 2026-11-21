ALTER TABLE "registrations" ALTER COLUMN "updated_at" SET DEFAULT clock_timestamp();--> statement-breakpoint
ALTER TABLE "check_ins" ADD COLUMN "scan_updated_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "check_ins" ALTER COLUMN "scan_updated_at" SET DEFAULT clock_timestamp();--> statement-breakpoint
CREATE INDEX "check_ins_registration_scan_updated_idx" ON "check_ins" USING btree ("registration_id","scan_updated_at");