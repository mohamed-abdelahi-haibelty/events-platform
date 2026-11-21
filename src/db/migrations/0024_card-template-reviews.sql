CREATE TYPE "public"."card_template_review_status" AS ENUM('pending', 'changes_requested', 'approved');--> statement-breakpoint
CREATE TABLE "card_template_reviews" (
	"id" uuid PRIMARY KEY NOT NULL,
	"event_id" uuid NOT NULL,
	"template_id" uuid NOT NULL,
	"status" "card_template_review_status" DEFAULT 'pending' NOT NULL,
	"comment" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "card_template_reviews_comment_check" CHECK (("card_template_reviews"."status" = 'changes_requested') = ("card_template_reviews"."comment" is not null))
);
--> statement-breakpoint
ALTER TABLE "card_template_reviews" ADD CONSTRAINT "card_template_reviews_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "card_template_reviews" ADD CONSTRAINT "card_template_reviews_template_id_card_templates_id_fk" FOREIGN KEY ("template_id") REFERENCES "public"."card_templates"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "card_template_reviews_event_unique" ON "card_template_reviews" USING btree ("event_id");--> statement-breakpoint
CREATE UNIQUE INDEX "card_template_reviews_template_unique" ON "card_template_reviews" USING btree ("template_id");