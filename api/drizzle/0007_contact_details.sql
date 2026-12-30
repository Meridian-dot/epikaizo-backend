-- The live settings still held the starter address and empty links. Anything staff typed in themselves is kept.
UPDATE "site_settings" SET "data" = jsonb_set("data", '{contact,address}', '"Erf 1140, Outapi, Omusati Region, Namibia"')
WHERE "data" #>> '{contact,address}' ILIKE '%placeholder%';
--> statement-breakpoint
UPDATE "site_settings" SET "data" = jsonb_set("data", '{links,instagram}', '"https://www.instagram.com/epikaizoguest/"')
WHERE "data" #>> '{links,instagram}' = '';
--> statement-breakpoint
UPDATE "site_settings" SET "data" = jsonb_set("data", '{links,googleMaps}', '"https://maps.app.goo.gl/6U1rnV8P3Scc36j1A"')
WHERE "data" #>> '{links,googleMaps}' = '';
