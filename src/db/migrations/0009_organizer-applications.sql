CREATE TYPE "public"."organizer_document_kind" AS ENUM('supporting');--> statement-breakpoint
CREATE TYPE "public"."organizer_type" AS ENUM('company', 'association', 'public_body', 'school', 'individual', 'other');--> statement-breakpoint
CREATE TABLE "organizer_documents" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organizer_id" uuid NOT NULL,
	"asset_public_id" text NOT NULL,
	"format" text NOT NULL,
	"kind" "organizer_document_kind" DEFAULT 'supporting' NOT NULL,
	"uploaded_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "organizer_documents_asset_public_id_unique" UNIQUE("asset_public_id"),
	CONSTRAINT "organizer_documents_asset_check" CHECK ("organizer_documents"."asset_public_id" ~ '^(prod|preview|dev)/private_document/[A-Za-z0-9_-]{1,100}$'),
	CONSTRAINT "organizer_documents_format_check" CHECK ("organizer_documents"."format" in ('jpg', 'png', 'webp', 'pdf'))
);
--> statement-breakpoint
ALTER TABLE "organizers" ADD COLUMN "organization_type" "organizer_type";--> statement-breakpoint
ALTER TABLE "organizers" ADD COLUMN "city_id" uuid;--> statement-breakpoint
ALTER TABLE "organizer_documents" ADD CONSTRAINT "organizer_documents_organizer_id_organizers_id_fk" FOREIGN KEY ("organizer_id") REFERENCES "public"."organizers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "organizer_documents" ADD CONSTRAINT "organizer_documents_uploaded_by_user_id_fk" FOREIGN KEY ("uploaded_by") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "organizer_documents_organizer_idx" ON "organizer_documents" USING btree ("organizer_id","created_at");--> statement-breakpoint
CREATE INDEX "organizer_documents_uploaded_by_idx" ON "organizer_documents" USING btree ("uploaded_by");--> statement-breakpoint
ALTER TABLE "organizers" ADD CONSTRAINT "organizers_city_id_cities_id_fk" FOREIGN KEY ("city_id") REFERENCES "public"."cities"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "organizers_city_idx" ON "organizers" USING btree ("city_id");