ALTER TABLE "events" ADD COLUMN "capacity_80_notified" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "capacity_full_notified" boolean DEFAULT false NOT NULL;