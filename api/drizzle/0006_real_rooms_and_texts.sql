-- Loads the guest house's real 16 rooms and replaces the starter texts. Runs once, on the next deploy.
-- Everything here can be changed later in the dashboard. Bookings are never touched.
-- PRICES ARE TO BE CONFIRMED BY THE CLIENT: they are the 24 Nov 2026 prices, mapped onto the new bed setups.
-- The starter rooms are hidden, not deleted, because old bookings may point at them.
UPDATE "room_types" SET "is_active" = false WHERE "slug" IN ('standard-double', 'twin-room', 'family-suite');
--> statement-breakpoint
DELETE FROM "photos" WHERE "url" LIKE 'https://placehold.co/%';
--> statement-breakpoint
INSERT INTO "amenities" ("name", "icon") VALUES
  ('Air conditioning', 'aircon'),
  ('TV', 'tv'),
  ('Fridge', 'fridge'),
  ('Private bathroom', 'bath'),
  ('Closet', 'closet'),
  ('Kettle and coffee', 'kettle'),
  ('Shared bathroom and shower', 'bath'),
  ('Shared sitting room', 'lounge'),
  ('Free parking', 'parking')
ON CONFLICT ("name") DO NOTHING;
--> statement-breakpoint
INSERT INTO "room_types" ("name", "slug", "description", "price_per_night", "max_guests", "total_units", "sort_order") VALUES
  ('Standard Room', 'standard', 'A comfortable room with its own bathroom, made up the way you like it: one queen bed, one 3/4 bed, or two 3/4 beds for two people who want their own.

Some of the upstairs rooms have a balcony. If you would like one, tell us in your note and we will do our best.', 400, 2, 10, 1)
ON CONFLICT ("slug") DO NOTHING;
--> statement-breakpoint
INSERT INTO "room_setups" ("room_type_id", "name", "max_guests", "price_per_night", "sort_order")
SELECT r."id", v."name", v."guests", v."price", v."pos" FROM "room_types" r, (VALUES
  ('Double, queen bed', 2, 550, 1),
  ('Single, queen bed', 1, 400, 2),
  ('Twin, two 3/4 beds', 2, 550, 3),
  ('Single, 3/4 bed', 1, 400, 4)
) AS v("name", "guests", "price", "pos")
WHERE r."slug" = 'standard' AND NOT EXISTS (SELECT 1 FROM "room_setups" x WHERE x."room_type_id" = r."id");
--> statement-breakpoint
INSERT INTO "room_type_amenities" ("room_type_id", "amenity_id")
SELECT r."id", a."id" FROM "room_types" r, "amenities" a
WHERE r."slug" = 'standard' AND a."name" IN ('Air conditioning', 'TV', 'Fridge', 'Private bathroom', 'Closet', 'Kettle and coffee', 'Free parking')
ON CONFLICT DO NOTHING;
--> statement-breakpoint
INSERT INTO "room_types" ("name", "slug", "description", "price_per_night", "max_guests", "total_units", "sort_order") VALUES
  ('Family Room', 'family', 'Our most spacious rooms. We can make them up for a family, for a couple, for two friends, or for one person who likes the extra space.

Families can choose a queen bed with a single, or two 3/4 beds with a single.', 440, 3, 2, 2)
ON CONFLICT ("slug") DO NOTHING;
--> statement-breakpoint
INSERT INTO "room_setups" ("room_type_id", "name", "max_guests", "price_per_night", "sort_order")
SELECT r."id", v."name", v."guests", v."price", v."pos" FROM "room_types" r, (VALUES
  ('Family, queen bed and single', 3, 850, 1),
  ('Family, two 3/4 beds and single', 3, 850, 2),
  ('Double, queen bed', 2, 550, 3),
  ('Twin, two beds', 2, 550, 4),
  ('Single, queen bed', 1, 440, 5),
  ('Single, 3/4 bed', 1, 440, 6)
) AS v("name", "guests", "price", "pos")
WHERE r."slug" = 'family' AND NOT EXISTS (SELECT 1 FROM "room_setups" x WHERE x."room_type_id" = r."id");
--> statement-breakpoint
INSERT INTO "room_type_amenities" ("room_type_id", "amenity_id")
SELECT r."id", a."id" FROM "room_types" r, "amenities" a
WHERE r."slug" = 'family' AND a."name" IN ('Air conditioning', 'TV', 'Fridge', 'Private bathroom', 'Closet', 'Kettle and coffee', 'Free parking')
ON CONFLICT DO NOTHING;
--> statement-breakpoint
INSERT INTO "room_types" ("name", "slug", "description", "price_per_night", "max_guests", "total_units", "sort_order") VALUES
  ('Compact Bunker Room', 'compact-bunker', 'Sleep inside the old cross-shaped bunker. Each of these four small rooms has one 3/4 bed, for one person or for two who don''t mind sleeping close.

The bathroom and shower are shared, and so is the bunker''s sitting room.', 300, 2, 4, 3)
ON CONFLICT ("slug") DO NOTHING;
--> statement-breakpoint
INSERT INTO "room_setups" ("room_type_id", "name", "max_guests", "price_per_night", "sort_order")
SELECT r."id", v."name", v."guests", v."price", v."pos" FROM "room_types" r, (VALUES
  ('Single, 3/4 bed', 1, 300, 1),
  ('For two, one 3/4 bed', 2, 400, 2)
) AS v("name", "guests", "price", "pos")
WHERE r."slug" = 'compact-bunker' AND NOT EXISTS (SELECT 1 FROM "room_setups" x WHERE x."room_type_id" = r."id");
--> statement-breakpoint
INSERT INTO "room_type_amenities" ("room_type_id", "amenity_id")
SELECT r."id", a."id" FROM "room_types" r, "amenities" a
WHERE r."slug" = 'compact-bunker' AND a."name" IN ('Air conditioning', 'Shared bathroom and shower', 'Shared sitting room', 'Free parking')
ON CONFLICT DO NOTHING;
--> statement-breakpoint
INSERT INTO "page_content" ("key", "title", "body", "subtitle", "sections") VALUES
  ('home', 'Welcome to Epikaizo Guest House', 'Comfortable rooms, a restaurant locals love and a warm welcome in the heart of Outapi, northern Namibia. Our doors have been open since 2011.', '', '[{"heading": "", "body": "Comfortable rooms, a restaurant locals love and a warm welcome in the heart of Outapi, northern Namibia. Our doors have been open since 2011."}]'::jsonb)
ON CONFLICT ("key") DO UPDATE SET "title" = EXCLUDED."title", "body" = EXCLUDED."body", "subtitle" = EXCLUDED."subtitle", "sections" = EXCLUDED."sections"
WHERE "page_content"."subtitle" ILIKE '%placeholder%' OR "page_content"."body" ILIKE '%placeholder%' OR "page_content"."sections"::text ILIKE '%placeholder%';
--> statement-breakpoint
INSERT INTO "page_content" ("key", "title", "body", "subtitle", "sections") VALUES
  ('about', 'A Place Where History Lives On', 'Epikaizo Guest House opened in 2011 with a simple purpose: to give visitors to Outapi a welcoming place to stay, good food and genuine hospitality.

Part of the guest house sits in an old cross-shaped military bunker. Rather than let it disappear into the past, we made it part of the place.', '', '[{"heading": "", "body": "Epikaizo Guest House opened in 2011 with a simple purpose: to give visitors to Outapi a welcoming place to stay, good food and genuine hospitality.\n\nPart of the guest house sits in an old cross-shaped military bunker. Rather than let it disappear into the past, we made it part of the place."}]'::jsonb)
ON CONFLICT ("key") DO UPDATE SET "title" = EXCLUDED."title", "body" = EXCLUDED."body", "subtitle" = EXCLUDED."subtitle", "sections" = EXCLUDED."sections"
WHERE "page_content"."subtitle" ILIKE '%placeholder%' OR "page_content"."body" ILIKE '%placeholder%' OR "page_content"."sections"::text ILIKE '%placeholder%';
--> statement-breakpoint
INSERT INTO "page_content" ("key", "title", "body", "subtitle", "sections") VALUES
  ('rooms', 'Rest Easy. Feel at Home.', 'Sixteen rooms of three types: standard, family and four small ones inside the old bunker. Pick the type you like, then tell us how to make up the beds.', '', '[{"heading": "", "body": "Sixteen rooms of three types: standard, family and four small ones inside the old bunker. Pick the type you like, then tell us how to make up the beds."}]'::jsonb)
ON CONFLICT ("key") DO UPDATE SET "title" = EXCLUDED."title", "body" = EXCLUDED."body", "subtitle" = EXCLUDED."subtitle", "sections" = EXCLUDED."sections"
WHERE "page_content"."subtitle" ILIKE '%placeholder%' OR "page_content"."body" ILIKE '%placeholder%' OR "page_content"."sections"::text ILIKE '%placeholder%';
--> statement-breakpoint
INSERT INTO "page_content" ("key", "title", "body", "subtitle", "sections") VALUES
  ('restaurant', 'Good Food. Generous Hospitality.', 'Traditional Namibian dishes, familiar Western plates and the pizza everyone in Outapi talks about. Come for breakfast, stop in for lunch or sit down to dinner.', '', '[{"heading": "", "body": "Traditional Namibian dishes, familiar Western plates and the pizza everyone in Outapi talks about. Come for breakfast, stop in for lunch or sit down to dinner."}]'::jsonb)
ON CONFLICT ("key") DO UPDATE SET "title" = EXCLUDED."title", "body" = EXCLUDED."body", "subtitle" = EXCLUDED."subtitle", "sections" = EXCLUDED."sections"
WHERE "page_content"."subtitle" ILIKE '%placeholder%' OR "page_content"."body" ILIKE '%placeholder%' OR "page_content"."sections"::text ILIKE '%placeholder%';
--> statement-breakpoint
INSERT INTO "page_content" ("key", "title", "body", "subtitle", "sections") VALUES
  ('events', 'A Space to Meet, Learn and Connect', 'A practical hall for meetings, training and workshops in Outapi, with meals from our own kitchen and rooms for people who stay over.', '', '[{"heading": "", "body": "A practical hall for meetings, training and workshops in Outapi, with meals from our own kitchen and rooms for people who stay over."}]'::jsonb)
ON CONFLICT ("key") DO UPDATE SET "title" = EXCLUDED."title", "body" = EXCLUDED."body", "subtitle" = EXCLUDED."subtitle", "sections" = EXCLUDED."sections"
WHERE "page_content"."subtitle" ILIKE '%placeholder%' OR "page_content"."body" ILIKE '%placeholder%' OR "page_content"."sections"::text ILIKE '%placeholder%';
--> statement-breakpoint
INSERT INTO "page_content" ("key", "title", "body", "subtitle", "sections") VALUES
  ('contact', 'Come and Say Hello', 'Planning a stay, a family dinner or a training for your team? Call, WhatsApp or email us, or simply walk in.', '', '[{"heading": "", "body": "Planning a stay, a family dinner or a training for your team? Call, WhatsApp or email us, or simply walk in."}]'::jsonb)
ON CONFLICT ("key") DO UPDATE SET "title" = EXCLUDED."title", "body" = EXCLUDED."body", "subtitle" = EXCLUDED."subtitle", "sections" = EXCLUDED."sections"
WHERE "page_content"."subtitle" ILIKE '%placeholder%' OR "page_content"."body" ILIKE '%placeholder%' OR "page_content"."sections"::text ILIKE '%placeholder%';
--> statement-breakpoint
-- "Guest House" is two words. \m only matches at the start of a word, so the email address is left alone.
UPDATE "page_content" SET
  "title" = regexp_replace(regexp_replace("title", '\mGuesthouse', 'Guest House', 'g'), '\mguesthouse', 'guest house', 'g'),
  "subtitle" = regexp_replace(regexp_replace("subtitle", '\mGuesthouse', 'Guest House', 'g'), '\mguesthouse', 'guest house', 'g'),
  "body" = regexp_replace(regexp_replace("body", '\mGuesthouse', 'Guest House', 'g'), '\mguesthouse', 'guest house', 'g'),
  "sections" = regexp_replace(regexp_replace("sections"::text, '\mGuesthouse', 'Guest House', 'g'), '\mguesthouse', 'guest house', 'g')::jsonb;
--> statement-breakpoint
-- Hours from the client's 27 Dec notes: the restaurant opens at 08:00, room service is 08:00 to 22:00 for N$ 20.
UPDATE "site_settings" SET "data" =
  jsonb_set(jsonb_set("data", '{restaurant,openingTime}', '"08:00"'), '{ordering,roomService}', '{"from": "08:00", "to": "22:00", "deliveryFee": 20}')
WHERE "data" ? 'restaurant' AND "data" ? 'ordering';
--> statement-breakpoint
UPDATE "site_settings" SET "data" = jsonb_set("data", '{ordering,collection,from}', '"08:00"')
WHERE "data" #>> '{ordering,collection,from}' IN ('11:00', '21:00');
