CREATE TABLE "cities" (
	"id" uuid PRIMARY KEY NOT NULL,
	"slug" text NOT NULL,
	"name_fr" text NOT NULL,
	"name_ar" text NOT NULL,
	"name_en" text NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"merged_into_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cities_slug_unique" UNIQUE("slug"),
	CONSTRAINT "cities_slug_check" CHECK ("cities"."slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
	CONSTRAINT "cities_names_check" CHECK (btrim("cities"."name_fr") <> '' and btrim("cities"."name_ar") <> '' and btrim("cities"."name_en") <> ''),
	CONSTRAINT "cities_not_self_merged_check" CHECK ("cities"."merged_into_id" <> "cities"."id")
);
--> statement-breakpoint
CREATE TABLE "domains" (
	"id" uuid PRIMARY KEY NOT NULL,
	"slug" text NOT NULL,
	"name_fr" text NOT NULL,
	"name_ar" text NOT NULL,
	"name_en" text NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"merged_into_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "domains_slug_unique" UNIQUE("slug"),
	CONSTRAINT "domains_slug_check" CHECK ("domains"."slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
	CONSTRAINT "domains_names_check" CHECK (btrim("domains"."name_fr") <> '' and btrim("domains"."name_ar") <> '' and btrim("domains"."name_en") <> ''),
	CONSTRAINT "domains_not_self_merged_check" CHECK ("domains"."merged_into_id" <> "domains"."id")
);
--> statement-breakpoint
CREATE TABLE "event_types" (
	"id" uuid PRIMARY KEY NOT NULL,
	"slug" text NOT NULL,
	"name_fr" text NOT NULL,
	"name_ar" text NOT NULL,
	"name_en" text NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"merged_into_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "event_types_slug_unique" UNIQUE("slug"),
	CONSTRAINT "event_types_slug_check" CHECK ("event_types"."slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
	CONSTRAINT "event_types_names_check" CHECK (btrim("event_types"."name_fr") <> '' and btrim("event_types"."name_ar") <> '' and btrim("event_types"."name_en") <> ''),
	CONSTRAINT "event_types_not_self_merged_check" CHECK ("event_types"."merged_into_id" <> "event_types"."id")
);
--> statement-breakpoint
ALTER TABLE "cities" ADD CONSTRAINT "cities_merged_into_id_fk" FOREIGN KEY ("merged_into_id") REFERENCES "public"."cities"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "domains" ADD CONSTRAINT "domains_merged_into_id_fk" FOREIGN KEY ("merged_into_id") REFERENCES "public"."domains"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_types" ADD CONSTRAINT "event_types_merged_into_id_fk" FOREIGN KEY ("merged_into_id") REFERENCES "public"."event_types"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "cities_merged_into_idx" ON "cities" USING btree ("merged_into_id");--> statement-breakpoint
CREATE INDEX "domains_merged_into_idx" ON "domains" USING btree ("merged_into_id");--> statement-breakpoint
CREATE INDEX "event_types_merged_into_idx" ON "event_types" USING btree ("merged_into_id");