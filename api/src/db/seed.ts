// Fills a DEVELOPMENT database with the rooms, menu, page texts and settings.
// Run with: npm run db:seed
// WARNING: it empties the rooms, menu, content and bookings tables first.
// Never run it against staging or production.
import { readFileSync } from "node:fs";
import bcrypt from "bcryptjs";
import { sql } from "drizzle-orm";
import { db, pool } from "./index.js";
import {
  adminUsers,
  menuCategories,
  menuItems,
  restaurantSettings,
  siteSettings,
} from "./schema.js";
import { env } from "../env.js";
import { DEFAULT_SETTINGS } from "../lib/settings.js";
import { guessMenuKind } from "../lib/menu.js";
import { REAL_MENU } from "./menu-data.js";

if (env.NODE_ENV === "production") {
  console.error("Refusing to seed a production database.");
  process.exit(1);
}

// DEV-ONLY login for the dashboard. NOT a real secret: change it (or set
// ADMIN_SEED_PASSWORD in .env) before anyone outside the team can reach the API.
const DEV_ADMIN_USERNAME = "admin";
const DEV_ADMIN_PASSWORD = process.env.ADMIN_SEED_PASSWORD || "epikaizo-dev-only";

const REAL_DATA = new URL("../../drizzle/0006_real_rooms_and_texts.sql", import.meta.url);

async function seed() {
  await db.transaction(async (tx) => {
    // Empty the tables (bookings too, since they point at rooms).
    await tx.execute(sql`
      truncate table room_bookings, table_bookings, blocked_dates, photos,
        room_type_amenities, amenities, room_types, menu_items, menu_categories, food_orders,
        page_content, restaurant_settings, room_setups, site_settings, table_blocks, email_log
      restart identity cascade
    `);

    // --- Menu: the restaurant's real menu (menu-data.ts) ---
    for (const [i, section] of REAL_MENU.entries()) {
      const [cat] = await tx.insert(menuCategories).values({ name: section.name, sortOrder: i + 1, kind: guessMenuKind(section.name) }).returning();
      await tx.insert(menuItems).values(
        section.items.map((d, j) => ({
          categoryId: cat.id,
          name: d.name,
          description: d.description ?? "",
          price: d.price,
          dietaryTags: d.dietaryTags ?? [],
          sideOptions: d.sideOptions ?? [],
          sortOrder: j + 1,
        })),
      );
    }

    // --- Restaurant booking rules (fake until Dev C confirms with the client) ---
    await tx.insert(restaurantSettings).values({
      id: 1,
      openingTime: "08:00",
      closingTime: "22:00",
      slotMinutes: 30,
      maxCoversPerSlot: 20,
    });

    // --- Website settings (dashboard Settings page) ---
    // Restaurant times match restaurant_settings above.
    await tx.insert(siteSettings).values({ id: 1, data: DEFAULT_SETTINGS });

    // --- The real rooms, setups and page texts: the same file that `db:migrate` runs once ---
    for (const statement of readFileSync(REAL_DATA, "utf8").split("--> statement-breakpoint")) await tx.execute(sql.raw(statement));

    // --- Dev admin login (kept if it exists, password reset to the dev one) ---
    const passwordHash = await bcrypt.hash(DEV_ADMIN_PASSWORD, 10);
    await tx
      .insert(adminUsers)
      .values({ name: "Dev Admin", username: DEV_ADMIN_USERNAME, passwordHash, role: "manager" })
      .onConflictDoUpdate({ target: adminUsers.username, set: { passwordHash, role: "manager" } });
  });

  console.log(`Seed complete: 16 rooms of 3 types, the real menu (${REAL_MENU.length} sections), 6 pages, settings.`);
  console.log(`Dev admin login: ${DEV_ADMIN_USERNAME} / ${DEV_ADMIN_PASSWORD} (dev only)`);
}

seed()
  .catch((err) => {
    console.error("Seed failed:", err);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
