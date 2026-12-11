CREATE TABLE "site_visits" (
	"day" date NOT NULL,
	"path" text NOT NULL,
	"views" integer DEFAULT 0 NOT NULL,
	"sessions" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "site_visits_day_path_pk" PRIMARY KEY("day","path")
);
--> statement-breakpoint
ALTER TABLE "blocked_dates" ADD COLUMN "source" text DEFAULT 'blocked' NOT NULL;--> statement-breakpoint
ALTER TABLE "table_bookings" ADD COLUMN "source" text DEFAULT 'website' NOT NULL;