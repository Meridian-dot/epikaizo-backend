-- The live settings still held the starter address and empty links. Anything staff typed in themselves is kept.
UPDATE "site_settings" SET "data" = jsonb_set("data", '{contact,address}', '"Erf 1140, Outapi, Omusati Region, Namibia"')
WHERE "data" #>> '{contact,address}' ILIKE '%placeholder%';
--> statement-breakpoint
UPDATE "site_settings" SET "data" = jsonb_set("data", '{links,instagram}', '"https://www.instagram.com/epikaizoguest/"')
WHERE "data" #>> '{links,instagram}' = '';
--> statement-breakpoint
UPDATE "site_settings" SET "data" = jsonb_set("data", '{links,googleMaps}', '"https://maps.app.goo.gl/6U1rnV8P3Scc36j1A"')
WHERE "data" #>> '{links,googleMaps}' = '';
--> statement-breakpoint
-- 20 was the starter value. The client's own number (24 Nov 2026) is 70 seats.
UPDATE "site_settings" SET "data" = jsonb_set("data", '{restaurant,maxCoversPerSlot}', '70')
WHERE "data" #>> '{restaurant,maxCoversPerSlot}' = '20';
--> statement-breakpoint
UPDATE "restaurant_settings" SET "max_covers_per_slot" = 70 WHERE "max_covers_per_slot" = 20;
