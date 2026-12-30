// Read-only endpoints for the public website (epikaizo-frontend, src/lib/api.ts).
// Same data as /rooms, /menu and /content, in the shapes the website expects
// (epikaizo-frontend src/lib/types.ts), plus setups and settings.
//   GET /public/rooms          active room types with setups
//   GET /public/rooms/:slug    one active room type
//   GET /public/menu           categories with items
//   GET /public/content/:key   page text (home, about, rooms, restaurant, events, contact)
//   GET /public/settings       contact details, hours, ordering times
//   GET /public/gallery        the dashboard's gallery photos
//   POST /public/visits        counts a page view for the dashboard's stats
import { Router } from "express";
import { and, asc, eq, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db/index.js";
import { menuCategories, menuItems, pageContent, photos, roomSetups, roomTypes, siteSettings, siteVisits } from "../db/schema.js";
import { HttpError } from "../middleware/errors.js";
import { CONTENT_KEYS } from "../lib/content.js";
import { ROOM_COUNT } from "../lib/rooms.js";
import { DEFAULT_SETTINGS, SiteSettingsSchema } from "../lib/settings.js";

export const publicRouter = Router();

// Dashboard edits must show up on the next page load, so nothing here is cached.
publicRouter.use((_req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});

const toPhoto = (p: typeof photos.$inferSelect) => ({ id: p.id, url: p.url, alt: p.alt, sortOrder: p.sortOrder });

async function loadRooms(where: SQL | undefined) {
  const rooms = await db.query.roomTypes.findMany({
    where: and(eq(roomTypes.isActive, true), where),
    orderBy: [asc(roomTypes.sortOrder), asc(roomTypes.name)],
    with: {
      amenities: { with: { amenity: true } },
      photos: { orderBy: [asc(photos.sortOrder)] },
      setups: { where: eq(roomSetups.isActive, true), orderBy: [asc(roomSetups.sortOrder), asc(roomSetups.id)] },
    },
  });
  return rooms.map((r) => ({
    id: r.id,
    name: r.name,
    slug: r.slug,
    description: r.description,
    maxGuests: r.maxGuests,
    totalUnits: r.totalUnits,
    isActive: r.isActive,
    sortOrder: r.sortOrder,
    amenities: r.amenities.map((a) => ({ id: a.amenity.id, name: a.amenity.name, icon: a.amenity.icon })),
    photos: r.photos.map(toPhoto),
    setups: r.setups.map((s) => ({
      id: s.id,
      roomTypeId: s.roomTypeId,
      name: s.name,
      maxGuests: s.maxGuests,
      pricePerNight: s.pricePerNight,
      isActive: s.isActive,
      sortOrder: s.sortOrder,
      onRequestOnly: s.onRequest,
    })),
  }));
}

publicRouter.get("/rooms", async (_req, res) => {
  res.json(await loadRooms(undefined));
});

publicRouter.get("/rooms/:slug", async (req, res) => {
  const { slug } = z.object({ slug: z.string().regex(/^[a-z0-9-]+$/) }).parse(req.params);
  const [room] = await loadRooms(eq(roomTypes.slug, slug));
  if (!room) throw new HttpError(404, "not_found", "Room not found");
  res.json(room);
});

publicRouter.get("/menu", async (_req, res) => {
  const categories = await db.query.menuCategories.findMany({
    orderBy: [asc(menuCategories.sortOrder), asc(menuCategories.name)],
    with: {
      items: { orderBy: [asc(menuItems.sortOrder), asc(menuItems.name)], with: { photos: { orderBy: [asc(photos.sortOrder)] } } },
    },
  });
  res.json(
    categories.map((c) => ({
      id: c.id,
      name: c.name,
      sortOrder: c.sortOrder,
      items: c.items.map((i) => ({
        id: i.id,
        categoryId: i.categoryId,
        name: i.name,
        description: i.description,
        price: i.price,
        dietaryTags: i.dietaryTags,
        isAvailable: i.isAvailable,
        sortOrder: i.sortOrder,
        sideOptions: i.sideOptions,
        photo: i.photos[0] ? toPhoto(i.photos[0]) : null,
      })),
    })),
  );
});

// The dashboard's gallery photos (Website page), in the order set there.
publicRouter.get("/gallery", async (_req, res) => {
  const rows = await db.select().from(photos).where(eq(photos.isGallery, true)).orderBy(asc(photos.sortOrder), asc(photos.id));
  res.json(rows.map(toPhoto));
});

publicRouter.get("/content/:key", async (req, res) => {
  const { key } = z.object({ key: z.enum(CONTENT_KEYS) }).parse(req.params);
  const page = await db.query.pageContent.findFirst({ where: eq(pageContent.key, key) });
  if (!page) throw new HttpError(404, "not_found", "Page content not found");
  res.json({
    key: page.key,
    title: page.title,
    body: page.body, // all section texts, blank line between them
    subtitle: page.subtitle,
    sections: page.sections,
    updatedAt: page.updatedAt,
  });
});

// The website's PublicSettings shape, built from the dashboard's settings.
// lateCheckOutFeePerHour, freeChildAgeMax and hallCapacity are the client's values; the dashboard can't change them yet.
publicRouter.get("/settings", async (_req, res) => {
  const row = await db.query.siteSettings.findFirst({ where: eq(siteSettings.id, 1) });
  const s = row ? SiteSettingsSchema.parse(row.data) : DEFAULT_SETTINGS;
  res.json({
    phone: s.contact.phone,
    whatsapp: s.contact.whatsapp,
    email: s.contact.email,
    address: s.contact.address,
    mapsUrl: s.links.googleMaps,
    instagramUrl: s.links.instagram,
    checkInTime: s.checkInTime,
    checkOutTime: s.checkOutTime,
    lateCheckOutFeePerHour: 50,
    freeChildAgeMax: 12,
    hallCapacity: 60,
    hallAreaM2: s.hallAreaM2,
    roomCount: ROOM_COUNT,
    restaurant: {
      openingTime: s.restaurant.openingTime,
      closingTime: s.restaurant.closingTime,
      slotMinutes: s.restaurant.slotMinutes,
      maxCoversPerSlot: s.restaurant.maxCoversPerSlot,
    },
    foodOrders: {
      isOrderingOpen: true,
      roomServiceFrom: s.ordering.roomService.from,
      roomServiceUntil: s.ordering.roomService.to,
      collectionFrom: s.ordering.collection.from,
      collectionUntil: s.ordering.collection.to,
      roomServiceFee: s.ordering.roomService.deliveryFee,
      prepMinutes: s.ordering.prepMinutes,
      preOrderNoticeHours: Math.round((s.restaurant.preOrderNoticeMinutes / 60) * 10) / 10,
    },
  });
});

// Page views for the dashboard's "Site visits" numbers. The website sends one per page it shows,
// with newSession: true on the first page of a visit. Nothing about the visitor is stored:
// just a counter per day and page.
const VisitBody = z.object({
  path: z.string().trim().max(200).regex(/^\/[A-Za-z0-9\-_/]*$/, "Send the page path, e.g. /rooms"),
  newSession: z.boolean().optional(),
});

publicRouter.post("/visits", async (req, res) => {
  const { path, newSession } = VisitBody.parse(req.body);
  // Group /rooms/family-suite etc. under one path per room, and trim a trailing slash.
  const clean = path.length > 1 ? path.replace(/\/+$/, "") : path;
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Windhoek" }).format(new Date());
  const sessions = newSession ? 1 : 0;
  await db
    .insert(siteVisits)
    .values({ day, path: clean, views: 1, sessions })
    .onConflictDoUpdate({
      target: [siteVisits.day, siteVisits.path],
      set: { views: sql`${siteVisits.views} + 1`, sessions: sql`${siteVisits.sessions} + ${sessions}` },
    });
  res.status(204).end();
});
