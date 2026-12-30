// Loads the restaurant's real menu (menu-data.ts) into the database.
//   npm run db:load-menu              adds the sections and dishes that are missing (safe to re-run;
//                                     dishes already there, and edits made in the dashboard, are kept)
//   npm run db:load-menu -- --replace deletes EVERY menu section and dish first (and their photos),
//                                     then loads the real menu. Use once to clear the placeholder menu.
import { and, eq, ilike } from "drizzle-orm";
import { db, pool } from "./index.js";
import { menuCategories, menuItems, photos } from "./schema.js";
import { guessMenuKind } from "../lib/menu.js";
import { REAL_MENU } from "./menu-data.js";
import { deleteUploadedFile } from "../lib/uploads.js";

const replace = process.argv.includes("--replace");

async function load() {
  let addedSections = 0;
  let addedDishes = 0;
  if (replace) {
    // Remove the files of dish photos too, not just the rows.
    const dishPhotos = await db.select({ url: photos.url }).from(photos).innerJoin(menuItems, eq(photos.menuItemId, menuItems.id));
    for (const p of dishPhotos) await deleteUploadedFile(p.url).catch(() => {});
  }
  await db.transaction(async (tx) => {
    if (replace) {
      await tx.delete(menuItems);
      await tx.delete(menuCategories);
    }
    for (const [i, section] of REAL_MENU.entries()) {
      let [cat] = await tx.select().from(menuCategories).where(ilike(menuCategories.name, section.name));
      if (!cat) {
        [cat] = await tx.insert(menuCategories).values({ name: section.name, sortOrder: i + 1, kind: guessMenuKind(section.name) }).returning();
        addedSections++;
      }
      for (const [j, dish] of section.items.entries()) {
        const [existing] = await tx
          .select({ id: menuItems.id })
          .from(menuItems)
          .where(and(eq(menuItems.categoryId, cat.id), ilike(menuItems.name, dish.name)));
        if (existing) continue;
        await tx.insert(menuItems).values({
          categoryId: cat.id,
          name: dish.name,
          description: dish.description ?? "",
          price: dish.price,
          dietaryTags: dish.dietaryTags ?? [],
          sideOptions: dish.sideOptions ?? [],
          sortOrder: j + 1,
        });
        addedDishes++;
      }
    }
  });
  const total = REAL_MENU.reduce((n, s) => n + s.items.length, 0);
  console.log(`${replace ? "Replaced the menu. " : ""}Added ${addedSections} sections and ${addedDishes} dishes (the real menu has ${REAL_MENU.length} sections, ${total} dishes).`);
}

load()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
