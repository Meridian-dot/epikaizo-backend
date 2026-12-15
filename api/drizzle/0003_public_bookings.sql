CREATE TABLE "event_enquiries" (
	"id" serial PRIMARY KEY NOT NULL,
	"reference" text NOT NULL,
	"guest_name" text NOT NULL,
	"organisation" text DEFAULT '' NOT NULL,
	"email" text DEFAULT '' NOT NULL,
	"phone" text NOT NULL,
	"event_date" date,
	"people" integer,
	"message" text NOT NULL,
	"status" text DEFAULT 'new' NOT NULL,
	"handled_by" integer,
	"handled_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "event_enquiries_reference_unique" UNIQUE("reference")
);
--> statement-breakpoint
ALTER TABLE "room_bookings" ADD COLUMN "setup_id" integer;--> statement-breakpoint
ALTER TABLE "room_bookings" ADD COLUMN "price_per_night" numeric(10, 2);--> statement-breakpoint
ALTER TABLE "room_bookings" ADD COLUMN "total_price" numeric(10, 2);--> statement-breakpoint
ALTER TABLE "room_bookings" ADD COLUMN "children_under_12" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "event_enquiries" ADD CONSTRAINT "event_enquiries_handled_by_admin_users_id_fk" FOREIGN KEY ("handled_by") REFERENCES "public"."admin_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "room_bookings" ADD CONSTRAINT "room_bookings_setup_id_room_setups_id_fk" FOREIGN KEY ("setup_id") REFERENCES "public"."room_setups"("id") ON DELETE no action ON UPDATE no action;