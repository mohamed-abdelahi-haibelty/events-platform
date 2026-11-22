ALTER TYPE "public"."notification_category" ADD VALUE 'org_account_events';--> statement-breakpoint
ALTER TYPE "public"."notification_category" ADD VALUE 'org_capacity';--> statement-breakpoint
ALTER TYPE "public"."notification_category" ADD VALUE 'org_daily_registrations';--> statement-breakpoint
ALTER TYPE "public"."notification_category" ADD VALUE 'org_actions';--> statement-breakpoint
ALTER TYPE "public"."notification_category" ADD VALUE 'event_day_scanner';--> statement-breakpoint
ALTER TYPE "public"."notification_category" ADD VALUE 'scan_invite';--> statement-breakpoint
ALTER TYPE "public"."notification_category" ADD VALUE 'admin_queue';--> statement-breakpoint
ALTER TABLE "notification_preferences" ADD COLUMN "org_account_events" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "notification_preferences" ADD COLUMN "org_capacity" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "notification_preferences" ADD COLUMN "org_daily_registrations" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "notification_preferences" ADD COLUMN "org_actions" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "notification_preferences" ADD COLUMN "event_day_scanner" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "notification_preferences" ADD COLUMN "scan_invite" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "notification_preferences" ADD COLUMN "admin_queue" boolean DEFAULT true NOT NULL;