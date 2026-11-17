CREATE TYPE "public"."card_template_kind" AS ENUM('standard', 'custom');--> statement-breakpoint
CREATE TYPE "public"."card_template_status" AS ENUM('draft', 'approved');--> statement-breakpoint
CREATE TABLE "card_templates" (
	"id" uuid PRIMARY KEY NOT NULL,
	"kind" "card_template_kind" NOT NULL,
	"organizer_id" uuid,
	"name" text NOT NULL,
	"config" jsonb NOT NULL,
	"status" "card_template_status" DEFAULT 'draft' NOT NULL,
	"approved_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "card_templates_owner_check" CHECK (("card_templates"."kind" = 'standard') = ("card_templates"."organizer_id" is null)),
	CONSTRAINT "card_templates_approval_check" CHECK ("card_templates"."kind" = 'standard' or "card_templates"."status" <> 'approved' or "card_templates"."approved_by" is not null),
	CONSTRAINT "card_templates_name_check" CHECK (btrim("card_templates"."name") <> ''),
	CONSTRAINT "card_templates_config_check" CHECK (jsonb_typeof("card_templates"."config") = 'object')
);
--> statement-breakpoint
ALTER TABLE "card_templates" ADD CONSTRAINT "card_templates_organizer_id_organizers_id_fk" FOREIGN KEY ("organizer_id") REFERENCES "public"."organizers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "card_templates" ADD CONSTRAINT "card_templates_approved_by_user_id_fk" FOREIGN KEY ("approved_by") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "card_templates_one_standard_unique" ON "card_templates" USING btree ("kind") WHERE "card_templates"."kind" = 'standard';--> statement-breakpoint
CREATE INDEX "card_templates_organizer_idx" ON "card_templates" USING btree ("organizer_id");--> statement-breakpoint
CREATE INDEX "card_templates_approved_by_idx" ON "card_templates" USING btree ("approved_by");--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_card_template_id_card_templates_id_fk" FOREIGN KEY ("card_template_id") REFERENCES "public"."card_templates"("id") ON DELETE restrict ON UPDATE no action;