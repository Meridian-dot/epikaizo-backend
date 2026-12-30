// Admin endpoints used by the staff dashboard (web/lib/admin-api.ts).
// Every route here needs a logged-in session (see middleware/auth.ts).
// Response shapes follow web/types/api.ts (Docking Spec v1.1).
//
// Built: summary, brief, stats, calendar, rooms + setups + amenities, photo upload + photos, menu, page content,
//        settings, users, room/table bookings (list + confirm/decline/cancel), blocked dates.
//        Notifications, period lists, blocked seats and diagnostics are in admin-extras.ts.
//        Food orders are in admin-orders.ts.
import { Router } from "express";
import { and, asc, count, desc, eq, gt, gte, ilike, inArray, lt, lte, max, min, ne, or, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import bcrypt from "bcryptjs";
import { db } from "../db/index.js";
import {
  adminUsers,
  amenities,
  blockedDates,
  foodOrders,
  menuCategories,
  menuItems,
  pageContent,
  photos,
  restaurantSettings,
  roomBookings,
  roomSetups,
  roomTypeAmenities,
  roomTypes,
  siteSettings,
  siteVisits,
  tableBookings,
} from "../db/schema.js";
import { HttpError } from "../middleware/errors.js";
import { endOtherSessions, requireManager, requireStaff, SESSION_COOKIE } from "../middleware/auth.js";
import { CONTENT_KEYS, sectionsToBody } from "../lib/content.js";
import { emailDecision, roomDetails, tableDetails } from "../lib/booking-emails.js";
import { emailsOn } from "../lib/email.js";
import { guessMenuKind } from "../lib/menu.js";
import { DEFAULT_SETTINGS, SiteSettingsSchema } from "../lib/settings.js";
import { loadTableBlocks } from "../services/table-blocks.js";
import { loadOrders, OPEN_ORDERS } from "./admin-orders.js";
import { loadSettings, seatedOn } from "./public-requests.js";
import { seatsLeftFor } from "../services/tables.js";
import { deleteUploadedFile, uploadPhoto } from "../lib/uploads.js";
import { getRoomAvailability, minAvailable } from "../services/availability.js";

export const adminRouter = Router();
adminRouter.use(requireStaff);

const notFound = (what = "That record") => new HttpError(404, "not_found", `${what} no longer exists.`);
const IdParams = z.object({ id: z.coerce.number().int().positive() });
const id = (params: unknown) => IdParams.parse(params).id;

const Text = (maxLen: number) => z.string().trim().max(maxLen);
const Name = z.string().trim().min(1, "Enter a name").max(120);
const Price = z.number().min(0).max(1_000_000);

const slugify = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");

const windhoekToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Windhoek" }).format(new Date());

// ---------------------------------------------------------------------------
// Dashboard home
// ---------------------------------------------------------------------------
adminRouter.get("/summary", async (_req, res) => {
  const today = windhoekToday();
  const n = async (table: typeof roomBookings | typeof tableBookings, where: SQL | undefined) =>
    (await db.select({ n: count() }).from(table).where(where))[0].n;
  res.json({
    pendingRoomRequests: await n(roomBookings, inArray(roomBookings.status, ["pending", "expired"])), // both still need an answer
    pendingTableRequests: await n(tableBookings, eq(tableBookings.status, "pending")),
    arrivalsToday: await n(roomBookings, and(eq(roomBookings.status, "confirmed"), eq(roomBookings.checkIn, today))),
    departuresToday: await n(roomBookings, and(eq(roomBookings.status, "confirmed"), eq(roomBookings.checkOut, today))),
    tableBookingsToday: await n(tableBookings, and(eq(tableBookings.status, "confirmed"), eq(tableBookings.date, today))),
    newOrders: await db.$count(foodOrders, eq(foodOrders.status, "received")),
    ordersInProgress: await db.$count(foodOrders, inArray(foodOrders.status, ["accepted", "out_for_delivery", "ready"])),
    emailsOn: emailsOn(), // so the dashboard only promises an email when one will be sent
  });
});

// ---------------------------------------------------------------------------
// Rooms, setups and amenities
// ---------------------------------------------------------------------------
async function loadAdminRooms(where?: SQL) {
  const rooms = await db.query.roomTypes.findMany({
    where,
    orderBy: [asc(roomTypes.sortOrder), asc(roomTypes.name)],
    with: {
      amenities: true,
      photos: { orderBy: [asc(photos.sortOrder)] },
      setups: { orderBy: [asc(roomSetups.sortOrder), asc(roomSetups.id)] },
    },
  });
  return rooms.map((r) => ({
    id: r.id,
    name: r.name,
    slug: r.slug,
    description: r.description,
    totalUnits: r.totalUnits,
    isActive: r.isActive,
    sortOrder: r.sortOrder,
    amenityIds: r.amenities.map((a) => a.amenityId),
    photos: r.photos.map((p) => ({ id: p.id, url: p.url, alt: p.alt, sortOrder: p.sortOrder })),
    setups: r.setups.map((s) => ({
      id: s.id,
      name: s.name,
      maxGuests: s.maxGuests,
      pricePerNight: s.pricePerNight,
      onRequest: s.onRequest,
      isActive: s.isActive,
      sortOrder: s.sortOrder,
    })),
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
  }));
}

async function loadAdminRoom(roomId: number) {
  const [room] = await loadAdminRooms(eq(roomTypes.id, roomId));
  if (!room) throw notFound("That room");
  return room;
}

// Keep room_types.price_per_night / max_guests (used by GET /rooms) in step with the setups:
// the cheapest active setup's price and the most guests any active setup takes.
async function syncRoomFromSetups(roomId: number) {
  const [agg] = await db
    .select({ price: min(roomSetups.pricePerNight), guests: max(roomSetups.maxGuests) })
    .from(roomSetups)
    .where(and(eq(roomSetups.roomTypeId, roomId), eq(roomSetups.isActive, true)));
  if (agg?.price == null || agg.guests == null) return;
  await db
    .update(roomTypes)
    .set({ pricePerNight: Number(agg.price), maxGuests: agg.guests })
    .where(eq(roomTypes.id, roomId));
}

async function setAmenities(roomId: number, amenityIds: number[]) {
  await db.delete(roomTypeAmenities).where(eq(roomTypeAmenities.roomTypeId, roomId));
  const unique = [...new Set(amenityIds)];
  if (unique.length) await db.insert(roomTypeAmenities).values(unique.map((amenityId) => ({ roomTypeId: roomId, amenityId })));
}

const RoomBody = z.object({
  name: Name,
  description: Text(5000),
  totalUnits: z.number().int().min(0).max(500),
  amenityIds: z.array(z.number().int().positive()).max(100),
  isActive: z.boolean().optional(),
  sortOrder: z.number().int().optional(),
});

adminRouter.get("/rooms", async (_req, res) => {
  res.json(await loadAdminRooms());
});

adminRouter.get("/rooms/:id", async (req, res) => {
  res.json(await loadAdminRoom(id(req.params)));
});

adminRouter.post("/rooms", async (req, res) => {
  const body = RoomBody.parse(req.body);
  const slug = slugify(body.name);
  if (!slug) throw new HttpError(400, "invalid_input", "Some fields are invalid", { name: ["Use some letters or numbers."] });
  if (await db.query.roomTypes.findFirst({ where: eq(roomTypes.slug, slug) }))
    throw new HttpError(409, "conflict", "Already used", { name: ["A room with this name already exists."] });
  const [{ n }] = await db.select({ n: count() }).from(roomTypes);
  const [room] = await db
    .insert(roomTypes)
    .values({
      name: body.name,
      slug,
      description: body.description,
      totalUnits: body.totalUnits,
      isActive: body.isActive ?? true,
      sortOrder: body.sortOrder ?? n + 1,
      // Filled in from the setups once the first one is added.
      pricePerNight: 0,
      maxGuests: 1,
    })
    .returning();
  await setAmenities(room.id, body.amenityIds);
  res.status(201).json(await loadAdminRoom(room.id));
});

// The slug (web address) stays the same when a room is renamed, so old links keep working.
adminRouter.patch("/rooms/:id", async (req, res) => {
  const roomId = id(req.params);
  const { amenityIds, ...changes } = RoomBody.partial().parse(req.body);
  if (!(await db.query.roomTypes.findFirst({ where: eq(roomTypes.id, roomId) }))) throw notFound("That room");
  if (Object.keys(changes).length) await db.update(roomTypes).set(changes).where(eq(roomTypes.id, roomId));
  if (amenityIds) await setAmenities(roomId, amenityIds);
  res.json(await loadAdminRoom(roomId));
});

const SetupBody = z.object({
  name: Name,
  maxGuests: z.number().int().min(1).max(50),
  pricePerNight: Price,
  onRequest: z.boolean(),
  sortOrder: z.number().int().optional(),
  isActive: z.boolean().optional(),
});

const toSetup = (s: typeof roomSetups.$inferSelect) => ({
  id: s.id,
  name: s.name,
  maxGuests: s.maxGuests,
  pricePerNight: s.pricePerNight,
  onRequest: s.onRequest,
  isActive: s.isActive,
  sortOrder: s.sortOrder,
});

adminRouter.post("/rooms/:id/setups", async (req, res) => {
  const roomId = id(req.params);
  const body = SetupBody.parse(req.body);
  if (!(await db.query.roomTypes.findFirst({ where: eq(roomTypes.id, roomId) }))) throw notFound("That room");
  const [{ n }] = await db.select({ n: count() }).from(roomSetups).where(eq(roomSetups.roomTypeId, roomId));
  const [setup] = await db
    .insert(roomSetups)
    .values({ ...body, roomTypeId: roomId, sortOrder: body.sortOrder ?? n + 1 })
    .returning();
  await syncRoomFromSetups(roomId);
  res.status(201).json(toSetup(setup));
});

adminRouter.patch("/setups/:id", async (req, res) => {
  const changes = SetupBody.partial().parse(req.body);
  const [setup] = await db.update(roomSetups).set(changes).where(eq(roomSetups.id, id(req.params))).returning();
  if (!setup) throw notFound("That setup");
  await syncRoomFromSetups(setup.roomTypeId);
  res.json(toSetup(setup));
});

adminRouter.get("/amenities", async (_req, res) => {
  res.json(await db.select().from(amenities).orderBy(asc(amenities.name)));
});

// Icon names match the drawings on the website (epikaizo-frontend RoomVisuals.tsx)
// and the dashboard's picker (web/components/admin/AmenityIcon.tsx). null = a plain dot.
const IconName = z.string().trim().regex(/^[a-z0-9-]{1,40}$/, "Choose an icon from the list.").nullable();

adminRouter.post("/amenities", async (req, res) => {
  const { name, icon } = z.object({ name: Name, icon: IconName.optional() }).parse(req.body);
  const [existing] = await db.select().from(amenities).where(ilike(amenities.name, name));
  if (existing) throw new HttpError(409, "conflict", "Already used", { name: ["This amenity already exists."] });
  const [a] = await db.insert(amenities).values({ name, icon: icon ?? null }).returning();
  res.status(201).json(a);
});

adminRouter.patch("/amenities/:id", async (req, res) => {
  const amenityId = id(req.params);
  const changes = z.object({ name: Name, icon: IconName }).partial().parse(req.body);
  if (changes.name) {
    const [clash] = await db.select().from(amenities).where(and(ilike(amenities.name, changes.name), ne(amenities.id, amenityId)));
    if (clash) throw new HttpError(409, "conflict", "Already used", { name: ["This amenity already exists."] });
  }
  const [a] = Object.keys(changes).length
    ? await db.update(amenities).set(changes).where(eq(amenities.id, amenityId)).returning()
    : await db.select().from(amenities).where(eq(amenities.id, amenityId));
  if (!a) throw notFound("That amenity");
  res.json(a);
});

// Also removes it from every room (room_type_amenities cascades).
adminRouter.delete("/amenities/:id", async (req, res) => {
  await db.delete(amenities).where(eq(amenities.id, id(req.params)));
  res.status(204).end();
});

// ---------------------------------------------------------------------------
// Photos: upload the file (POST /admin/uploads), then attach its URL (POST /admin/photos).
// ---------------------------------------------------------------------------
const toPhoto = (p: typeof photos.$inferSelect) => ({ id: p.id, url: p.url, alt: p.alt, sortOrder: p.sortOrder });

adminRouter.post("/uploads", ...uploadPhoto);

adminRouter.get("/photos", async (req, res) => {
  const { gallery } = z.object({ gallery: z.string().optional() }).parse(req.query);
  const where = gallery === "true" ? eq(photos.isGallery, true) : undefined;
  res.json((await db.select().from(photos).where(where).orderBy(asc(photos.sortOrder), asc(photos.id))).map(toPhoto));
});

adminRouter.post("/photos", async (req, res) => {
  const body = z
    .object({
      url: z.string().url().max(2000),
      alt: Text(300),
      roomTypeId: z.number().int().positive().optional(),
      menuItemId: z.number().int().positive().optional(),
      isGallery: z.boolean().optional(),
    })
    .parse(req.body);
  const where = body.roomTypeId
    ? eq(photos.roomTypeId, body.roomTypeId)
    : body.menuItemId
      ? eq(photos.menuItemId, body.menuItemId)
      : eq(photos.isGallery, true);
  // A menu item has at most one photo: replace the old one.
  if (body.menuItemId) {
    const old = await db.delete(photos).where(eq(photos.menuItemId, body.menuItemId)).returning();
    for (const p of old) await deleteUploadedFile(p.url);
  }
  const [{ n }] = await db.select({ n: count() }).from(photos).where(where);
  const [p] = await db
    .insert(photos)
    .values({
      url: body.url,
      alt: body.alt,
      roomTypeId: body.roomTypeId ?? null,
      menuItemId: body.menuItemId ?? null,
      isGallery: !body.roomTypeId && !body.menuItemId,
      sortOrder: n + 1,
    })
    .returning();
  res.status(201).json(toPhoto(p));
});

adminRouter.put("/photos/order", async (req, res) => {
  const { ids } = z.object({ ids: z.array(z.number().int().positive()).max(200) }).parse(req.body);
  await db.transaction(async (tx) => {
    for (const [i, photoId] of ids.entries()) await tx.update(photos).set({ sortOrder: i + 1 }).where(eq(photos.id, photoId));
  });
  res.status(204).end();
});

adminRouter.patch("/photos/:id", async (req, res) => {
  const { alt } = z.object({ alt: Text(300) }).parse(req.body);
  const [p] = await db.update(photos).set({ alt }).where(eq(photos.id, id(req.params))).returning();
  if (!p) throw notFound("That photo");
  res.json(toPhoto(p));
});

adminRouter.delete("/photos/:id", async (req, res) => {
  const [removed] = await db.delete(photos).where(eq(photos.id, id(req.params))).returning();
  if (removed) await deleteUploadedFile(removed.url);
  res.status(204).end();
});

// ---------------------------------------------------------------------------
// Menu
// ---------------------------------------------------------------------------
const DIETARY = ["vegetarian", "vegan", "halal", "gluten-free", "contains-nuts", "spicy",
  // Labels for drinks
  "contains-alcohol", "alcohol-free", "contains-caffeine", "caffeine-free", "sugar-free", "dairy-free"] as const;

const MenuKind = z.enum(["food", "drinks"]);

adminRouter.get("/menu/categories", async (_req, res) => {
  const rows = await db
    .select({
      id: menuCategories.id,
      name: menuCategories.name,
      sortOrder: menuCategories.sortOrder,
      kind: menuCategories.kind,
      itemCount: sql<number>`count(${menuItems.id})::int`,
    })
    .from(menuCategories)
    .leftJoin(menuItems, eq(menuItems.categoryId, menuCategories.id))
    .groupBy(menuCategories.id)
    .orderBy(asc(menuCategories.sortOrder), asc(menuCategories.name));
  res.json(rows);
});

adminRouter.post("/menu/categories", async (req, res) => {
  const { name, kind } = z.object({ name: Name, kind: MenuKind.optional() }).parse(req.body);
  const [{ n }] = await db.select({ n: count() }).from(menuCategories);
  const [c] = await db.insert(menuCategories).values({ name, sortOrder: n + 1, kind: kind ?? guessMenuKind(name) }).returning();
  res.status(201).json({ ...c, itemCount: 0 });
});

adminRouter.patch("/menu/categories/:id", async (req, res) => {
  const changes = z.object({ name: Name, sortOrder: z.number().int(), kind: MenuKind }).partial().parse(req.body);
  const catId = id(req.params);
  const [c] = await db.update(menuCategories).set(changes).where(eq(menuCategories.id, catId)).returning();
  if (!c) throw notFound("That category");
  const [{ n }] = await db.select({ n: count() }).from(menuItems).where(eq(menuItems.categoryId, catId));
  res.json({ ...c, itemCount: n });
});

adminRouter.delete("/menu/categories/:id", async (req, res) => {
  const catId = id(req.params);
  const [{ n }] = await db.select({ n: count() }).from(menuItems).where(eq(menuItems.categoryId, catId));
  if (n > 0) throw new HttpError(409, "not_empty", "This category still has dishes. Move or delete them first.");
  await db.delete(menuCategories).where(eq(menuCategories.id, catId));
  res.status(204).end();
});

async function loadMenuItems(where?: SQL) {
  const items = await db.query.menuItems.findMany({
    where,
    orderBy: [asc(menuItems.sortOrder), asc(menuItems.name)],
    with: { photos: { orderBy: [asc(photos.sortOrder)] } },
  });
  return items.map((i) => ({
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
  }));
}

const MenuItemBody = z.object({
  categoryId: z.number().int().positive(),
  name: Name,
  description: Text(2000),
  price: Price,
  dietaryTags: z.array(z.enum(DIETARY)).max(DIETARY.length),
  isAvailable: z.boolean(),
  sortOrder: z.number().int(),
  sideOptions: z.array(z.string().trim().min(1).max(60)).max(20),
});

async function categoryMustExist(categoryId: number | undefined) {
  if (categoryId === undefined) return;
  if (!(await db.query.menuCategories.findFirst({ where: eq(menuCategories.id, categoryId) })))
    throw new HttpError(400, "invalid_input", "Some fields are invalid", { categoryId: ["Choose a category."] });
}

adminRouter.get("/menu/items", async (req, res) => {
  const { categoryId } = z.object({ categoryId: z.coerce.number().int().positive().optional() }).parse(req.query);
  res.json(await loadMenuItems(categoryId ? eq(menuItems.categoryId, categoryId) : undefined));
});

adminRouter.post("/menu/items", async (req, res) => {
  const body = MenuItemBody.parse(req.body);
  await categoryMustExist(body.categoryId);
  const [item] = await db.insert(menuItems).values(body).returning();
  res.status(201).json((await loadMenuItems(eq(menuItems.id, item.id)))[0]);
});

adminRouter.patch("/menu/items/:id", async (req, res) => {
  const itemId = id(req.params);
  const changes = MenuItemBody.partial().parse(req.body);
  await categoryMustExist(changes.categoryId);
  const [item] = await db.update(menuItems).set(changes).where(eq(menuItems.id, itemId)).returning();
  if (!item) throw notFound("That dish");
  res.json((await loadMenuItems(eq(menuItems.id, itemId)))[0]);
});

adminRouter.delete("/menu/items/:id", async (req, res) => {
  await db.delete(menuItems).where(eq(menuItems.id, id(req.params)));
  res.status(204).end();
});

// ---------------------------------------------------------------------------
// Website text
// ---------------------------------------------------------------------------
const toPage = (p: typeof pageContent.$inferSelect) => ({
  key: p.key,
  title: p.title,
  subtitle: p.subtitle,
  sections: p.sections,
  updatedAt: p.updatedAt,
});

adminRouter.get("/content", async (_req, res) => {
  const rows = await db.select().from(pageContent);
  // Always in the same order as the dashboard's page list.
  res.json(
    CONTENT_KEYS.flatMap((key) => {
      const row = rows.find((r) => r.key === key);
      return row ? [toPage(row)] : [];
    }),
  );
});

const ContentBody = z.object({
  title: z.string().trim().min(1, "Enter a title").max(200),
  subtitle: Text(500),
  sections: z.array(z.object({ heading: Text(200), body: Text(10000) })).max(30),
});

adminRouter.put("/content/:key", async (req, res) => {
  const { key } = z.object({ key: z.enum(CONTENT_KEYS) }).parse(req.params);
  const body = ContentBody.parse(req.body);
  const values = { ...body, body: sectionsToBody(body.sections) };
  const [page] = await db
    .insert(pageContent)
    .values({ key, ...values })
    .onConflictDoUpdate({ target: pageContent.key, set: { ...values, updatedAt: new Date() } })
    .returning();
  res.json(toPage(page));
});

// ---------------------------------------------------------------------------
// Settings (reading: anyone logged in; saving: manager only)
// ---------------------------------------------------------------------------
adminRouter.get("/settings", async (_req, res) => {
  const row = await db.query.siteSettings.findFirst({ where: eq(siteSettings.id, 1) });
  res.json(row ? SiteSettingsSchema.parse(row.data) : DEFAULT_SETTINGS);
});

adminRouter.put("/settings", requireManager, async (req, res) => {
  const data = SiteSettingsSchema.parse(req.body);
  await db.transaction(async (tx) => {
    await tx
      .insert(siteSettings)
      .values({ id: 1, data })
      .onConflictDoUpdate({ target: siteSettings.id, set: { data, updatedAt: new Date() } });
    // Keep Dev B's restaurant_settings row (used for table slots) in step.
    const r = data.restaurant;
    const rest = { openingTime: r.openingTime, closingTime: r.closingTime, slotMinutes: r.slotMinutes, maxCoversPerSlot: r.maxCoversPerSlot };
    await tx
      .insert(restaurantSettings)
      .values({ id: 1, ...rest })
      .onConflictDoUpdate({ target: restaurantSettings.id, set: rest });
  });
  res.json(data);
});

// ---------------------------------------------------------------------------
// Staff logins (manager only)
// ---------------------------------------------------------------------------
const userColumns = { id: adminUsers.id, name: adminUsers.name, username: adminUsers.username, role: adminUsers.role };
const Password = z.string().min(10, "Use at least 10 characters.").max(200);
const Role = z.enum(["manager", "staff"]);

adminRouter.get("/users", requireManager, async (_req, res) => {
  res.json(await db.select(userColumns).from(adminUsers).orderBy(asc(adminUsers.name)));
});

adminRouter.post("/users", requireManager, async (req, res) => {
  const body = z
    .object({
      name: Name,
      username: z.string().trim().toLowerCase().regex(/^[a-z0-9.]{3,30}$/, "3 to 30 lowercase letters, numbers or dots."),
      password: Password,
      role: Role,
    })
    .parse(req.body);
  if (await db.query.adminUsers.findFirst({ where: eq(adminUsers.username, body.username) }))
    throw new HttpError(409, "conflict", "Already used", { username: ["Someone already has this username."] });
  const [u] = await db
    .insert(adminUsers)
    .values({ name: body.name, username: body.username, role: body.role, passwordHash: await bcrypt.hash(body.password, 10) })
    .returning(userColumns);
  res.status(201).json(u);
});

async function managerCount(exceptId: number) {
  const [{ n }] = await db
    .select({ n: count() })
    .from(adminUsers)
    .where(and(eq(adminUsers.role, "manager"), ne(adminUsers.id, exceptId)));
  return n;
}

adminRouter.patch("/users/:id", requireManager, async (req, res) => {
  const userId = id(req.params);
  const body = z.object({ name: Name, role: Role, password: Password }).partial().parse(req.body);
  if (body.role === "staff" && (await managerCount(userId)) === 0)
    throw new HttpError(409, "invalid_state", "There must be at least one manager.");
  const { password, ...rest } = body;
  const changes = { ...rest, ...(password ? { passwordHash: await bcrypt.hash(password, 10) } : {}) };
  const [u] = Object.keys(changes).length
    ? await db.update(adminUsers).set(changes).where(eq(adminUsers.id, userId)).returning(userColumns)
    : await db.select(userColumns).from(adminUsers).where(eq(adminUsers.id, userId));
  if (!u) throw notFound("That login");
  // A new password also logs that person out on every other device.
  if (password) await endOtherSessions(userId, userId === req.user!.id ? req.cookies?.[SESSION_COOKIE] : undefined);
  res.json(u);
});

adminRouter.delete("/users/:id", requireManager, async (req, res) => {
  const userId = id(req.params);
  const target = await db.query.adminUsers.findFirst({ where: eq(adminUsers.id, userId) });
  if (userId === req.user!.id || (target?.role === "manager" && (await managerCount(userId)) === 0))
    throw new HttpError(409, "invalid_state", "You can't remove your own login or the last manager.");
  await db.delete(adminUsers).where(eq(adminUsers.id, userId));
  res.status(204).end();
});

// ---------------------------------------------------------------------------
// Room and table bookings (list and decide). Guests can't send requests yet
// (POST /bookings/* is Dev B's next step), so these lists start empty.
// ---------------------------------------------------------------------------
const STATUSES = ["pending", "confirmed", "declined", "cancelled", "expired"] as const;
type Status = (typeof STATUSES)[number];
const ACTION_RESULT = { confirm: "confirmed", decline: "declined", cancel: "cancelled" } as const;
const ALLOWED: Record<Status, (keyof typeof ACTION_RESULT)[]> = {
  pending: ["confirm", "decline"],
  confirmed: ["cancel"],
  expired: ["confirm", "decline"],
  declined: [],
  cancelled: [],
};

const Paging = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});
const StatusList = z
  .string()
  .optional()
  .transform((s) => (s ? s.split(",") : []))
  .pipe(z.array(z.enum(STATUSES)));
const DateParam = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional();
const DecideBody = z.object({ action: z.enum(["confirm", "decline", "cancel"]), message: Text(2000).optional() });

const nightsBetween = (from: string, to: string) =>
  Math.round((Date.UTC(+to.slice(0, 4), +to.slice(5, 7) - 1, +to.slice(8, 10)) -
    Date.UTC(+from.slice(0, 4), +from.slice(5, 7) - 1, +from.slice(8, 10))) / 86_400_000);

async function decidedByNames(ids: (number | null)[]) {
  const wanted = [...new Set(ids.filter((x): x is number => x !== null))];
  if (!wanted.length) return new Map<number, string>();
  const rows = await db.select({ id: adminUsers.id, name: adminUsers.name }).from(adminUsers).where(inArray(adminUsers.id, wanted));
  return new Map(rows.map((r) => [r.id, r.name]));
}

export async function loadRoomBookings(where: SQL | undefined, order: SQL[], limit: number, offset: number) {
  const rows = await db
    .select({ b: roomBookings, roomName: roomTypes.name, price: roomTypes.pricePerNight, setupName: roomSetups.name })
    .from(roomBookings)
    .innerJoin(roomTypes, eq(roomBookings.roomTypeId, roomTypes.id))
    .leftJoin(roomSetups, eq(roomBookings.setupId, roomSetups.id))
    .where(where)
    .orderBy(...order)
    .limit(limit)
    .offset(offset);
  const names = await decidedByNames(rows.map((r) => r.b.decidedBy));
  return rows.map(({ b, roomName, price, setupName }) => {
    const nights = nightsBetween(b.checkIn, b.checkOut);
    // Bookings from the website (since 15 Dec 2026) store their setup and price.
    // Older ones fall back to the room type's current "from" price.
    const pricePerNight = b.pricePerNight ?? price;
    return {
      id: b.id,
      reference: b.reference,
      roomType: { id: b.roomTypeId, name: roomName },
      setup: b.setupId ? { id: b.setupId, name: setupName ?? "" } : { id: 0, name: "Not recorded" },
      checkIn: b.checkIn,
      checkOut: b.checkOut,
      nights,
      guests: b.guests,
      childrenUnder12: b.childrenUnder12,
      pricePerNight,
      totalPrice: b.totalPrice ?? pricePerNight * nights,
      guestName: b.guestName,
      email: b.email,
      phone: b.phone,
      notes: b.notes,
      status: b.status,
      expiresAt: b.expiresAt,
      decidedAt: b.decidedAt,
      decidedBy: b.decidedBy ? { id: b.decidedBy, name: names.get(b.decidedBy) ?? "" } : null,
      createdAt: b.createdAt,
    };
  });
}

adminRouter.get("/bookings/rooms", async (req, res) => {
  const f = Paging.extend({
    status: StatusList,
    from: DateParam,
    to: DateParam,
    q: z.string().trim().max(100).optional(),
    sort: z.enum(["createdAt", "checkIn"]).optional(),
  }).parse(req.query);
  const like = f.q ? `%${f.q}%` : undefined;
  const where = and(
    f.status.length ? inArray(roomBookings.status, f.status) : undefined,
    f.to ? lte(roomBookings.checkIn, f.to) : undefined,
    f.from ? gt(roomBookings.checkOut, f.from) : undefined,
    like
      ? or(ilike(roomBookings.guestName, like), ilike(roomBookings.email, like), ilike(roomBookings.phone, like), ilike(roomBookings.reference, like))
      : undefined,
  );
  const [{ n }] = await db.select({ n: count() }).from(roomBookings).where(where);
  const order = f.sort === "checkIn" ? [asc(roomBookings.checkIn)] : [desc(roomBookings.createdAt)];
  const items = await loadRoomBookings(where, order, f.pageSize, (f.page - 1) * f.pageSize);
  res.json({ items, total: n, page: f.page, pageSize: f.pageSize });
});

adminRouter.get("/bookings/rooms/:id", async (req, res) => {
  const [b] = await loadRoomBookings(eq(roomBookings.id, id(req.params)), [], 1, 0);
  if (!b) throw notFound("That booking");
  res.json(b);
});

adminRouter.patch("/bookings/rooms/:id", async (req, res) => {
  const bookingId = id(req.params);
  const { action, message } = DecideBody.parse(req.body);
  const current = await db.query.roomBookings.findFirst({ where: eq(roomBookings.id, bookingId) });
  if (!current) throw notFound("That booking");
  if (!ALLOWED[current.status].includes(action))
    throw new HttpError(409, "invalid_state", "Someone else has already changed this booking. It has been reloaded.");
  const status = ACTION_RESULT[action];
  await db.transaction(async (tx) => {
    if (status === "confirmed") {
      // Re-check the room is still free: an expired request has already given its room
      // back, and staff may have blocked dates or added off-site bookings since.
      await tx.select({ id: roomTypes.id }).from(roomTypes).where(eq(roomTypes.id, current.roomTypeId)).for("update");
      const availability = await getRoomAvailability(tx, current.roomTypeId, current.checkIn, current.checkOut, new Date(), current.id);
      if (!availability || minAvailable(availability.nights) < 1) {
        const full = availability?.nights.find((n) => n.available < 1)?.date;
        throw new HttpError(
          409,
          "unavailable",
          `This room is no longer free${full ? ` on the night of ${full}` : " for these dates"}. The booking stays unconfirmed: decline it or contact the guest.`,
        );
      }
    }
    await tx
      .update(roomBookings)
      .set({ status, decidedBy: req.user!.id, decidedAt: new Date(), ...(status === "confirmed" ? { expiresAt: null } : {}) })
      .where(eq(roomBookings.id, bookingId));
  });
  const [b] = await loadRoomBookings(eq(roomBookings.id, bookingId), [], 1, 0);
  void emailDecision({
    type: "room", reference: b.reference, guestName: b.guestName, email: b.email, status, message,
    details: roomDetails({ ...b, roomName: b.roomType.name, setupName: b.setup.name }),
  });
  res.json(b);
});

export async function loadTableBookings(where: SQL | undefined, limit: number, offset: number) {
  const rows = await db
    .select()
    .from(tableBookings)
    .where(where)
    .orderBy(asc(tableBookings.date), asc(tableBookings.timeSlot))
    .limit(limit)
    .offset(offset);
  const names = await decidedByNames(rows.map((r) => r.decidedBy));
  const preOrders = rows.length
    ? new Map(
        (
          await db
            .select({ bookingId: foodOrders.tableBookingId, reference: foodOrders.reference })
            .from(foodOrders)
            .where(inArray(foodOrders.tableBookingId, rows.map((r) => r.id)))
        ).map((o) => [o.bookingId, o.reference]),
      )
    : new Map<number | null, string>();
  return rows.map((b) => ({
    id: b.id,
    reference: b.reference,
    date: b.date,
    timeSlot: b.timeSlot.slice(0, 5),
    partySize: b.partySize,
    guestName: b.guestName,
    email: b.email,
    phone: b.phone,
    notes: b.notes,
    status: b.status,
    source: b.source,
    preOrderReference: preOrders.get(b.id) ?? null,
    decidedAt: b.decidedAt,
    decidedBy: b.decidedBy ? { id: b.decidedBy, name: names.get(b.decidedBy) ?? "" } : null,
    createdAt: b.createdAt,
  }));
}

adminRouter.get("/bookings/tables", async (req, res) => {
  const f = Paging.extend({
    date: DateParam,
    status: z.enum(STATUSES).optional(),
    q: z.string().trim().max(100).optional(),
  }).parse(req.query);
  const like = f.q ? `%${f.q}%` : undefined;
  const where = and(
    f.date ? eq(tableBookings.date, f.date) : undefined,
    f.status ? eq(tableBookings.status, f.status) : undefined,
    like
      ? or(ilike(tableBookings.guestName, like), ilike(tableBookings.email, like), ilike(tableBookings.phone, like), ilike(tableBookings.reference, like))
      : undefined,
  );
  const [{ n }] = await db.select({ n: count() }).from(tableBookings).where(where);
  const items = await loadTableBookings(where, f.pageSize, (f.page - 1) * f.pageSize);
  res.json({ items, total: n, page: f.page, pageSize: f.pageSize });
});

adminRouter.get("/bookings/tables/:id", async (req, res) => {
  const [b] = await loadTableBookings(eq(tableBookings.id, id(req.params)), 1, 0);
  if (!b) throw notFound("That booking");
  res.json(b);
});

adminRouter.patch("/bookings/tables/:id", async (req, res) => {
  const bookingId = id(req.params);
  const { action, message } = DecideBody.parse(req.body);
  const current = await db.query.tableBookings.findFirst({ where: eq(tableBookings.id, bookingId) });
  if (!current) throw notFound("That booking");
  if (!ALLOWED[current.status].includes(action))
    throw new HttpError(409, "invalid_state", "Someone else has already changed this booking. It has been reloaded.");
  await db.transaction(async (tx) => {
    await tx
      .update(tableBookings)
      .set({ status: ACTION_RESULT[action], decidedBy: req.user!.id, decidedAt: new Date() })
      .where(eq(tableBookings.id, bookingId));
    // No table means no meal: declining or cancelling also cancels the food ordered with it.
    if (action !== "confirm")
      await tx
        .update(foodOrders)
        .set({ status: "cancelled", decidedBy: req.user!.id })
        .where(and(eq(foodOrders.tableBookingId, bookingId), inArray(foodOrders.status, [...OPEN_ORDERS])));
  });
  const [b] = await loadTableBookings(eq(tableBookings.id, bookingId), 1, 0);
  void emailDecision({
    type: "table", reference: b.reference, guestName: b.guestName, email: b.email, status: ACTION_RESULT[action], message,
    details: tableDetails(b),
  });
  res.json(b);
});

// ---------------------------------------------------------------------------
// Blocked dates (endDate is not included, same as check-out)
// ---------------------------------------------------------------------------
export async function loadBlocked(where?: SQL) {
  const rows = await db
    .select({ b: blockedDates, roomTypeName: roomTypes.name })
    .from(blockedDates)
    .innerJoin(roomTypes, eq(blockedDates.roomTypeId, roomTypes.id))
    .where(where)
    .orderBy(asc(blockedDates.startDate));
  return rows.map(({ b, roomTypeName }) => ({
    id: b.id,
    roomTypeId: b.roomTypeId,
    roomTypeName,
    startDate: b.startDate,
    endDate: b.endDate,
    units: b.units,
    reason: b.reason,
    source: b.source as "blocked" | "offsite",
  }));
}

adminRouter.get("/blocked-dates", async (req, res) => {
  const f = z
    .object({ roomTypeId: z.coerce.number().int().positive().optional(), from: DateParam, to: DateParam })
    .parse(req.query);
  res.json(
    await loadBlocked(
      and(
        f.roomTypeId ? eq(blockedDates.roomTypeId, f.roomTypeId) : undefined,
        f.to ? lt(blockedDates.startDate, f.to) : undefined,
        f.from ? gt(blockedDates.endDate, f.from) : undefined,
      ),
    ),
  );
});

adminRouter.post("/blocked-dates", async (req, res) => {
  const body = z
    .object({
      roomTypeId: z.number().int().positive(),
      startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      units: z.number().int().min(1),
      reason: Text(500),
      // "offsite" = booked by phone, walk-in or another website. Optional: old dashboards don't send it.
      source: z.enum(["blocked", "offsite"]).optional(),
    })
    .refine((b) => b.endDate > b.startDate, { message: "The end date must be after the start date.", path: ["endDate"] })
    .parse(req.body);
  const room = await db.query.roomTypes.findFirst({ where: eq(roomTypes.id, body.roomTypeId) });
  if (!room) throw new HttpError(400, "invalid_input", "Some fields are invalid", { roomTypeId: ["Choose a room."] });
  if (body.units > room.totalUnits) throw new HttpError(409, "unavailable", `${room.name} only has ${room.totalUnits} rooms.`);
  const b = await db.transaction(async (tx) => {
    // Same lock as a booking, so a phone booking and a website booking can't both take the last room.
    await tx.select({ id: roomTypes.id }).from(roomTypes).where(eq(roomTypes.id, room.id)).for("update");
    const availability = await getRoomAvailability(tx, room.id, body.startDate, body.endDate);
    const short = availability?.nights.find((n) => n.available < body.units);
    if (short)
      throw new HttpError(
        409,
        "unavailable",
        `${room.name}: ${short.available === 0 ? "none are" : `only ${short.available} ${short.available === 1 ? "is" : "are"}`} free on the night of ${short.date}. Choose fewer rooms or other dates, or answer the waiting requests first.`,
      );
    const [row] = await tx.insert(blockedDates).values(body).returning();
    return row;
  });
  res.status(201).json((await loadBlocked(eq(blockedDates.id, b.id)))[0]);
});

adminRouter.delete("/blocked-dates/:id", async (req, res) => {
  await db.delete(blockedDates).where(eq(blockedDates.id, id(req.params)));
  res.status(204).end();
});

// ---------------------------------------------------------------------------
// Table bookings entered by staff (phone, walk-in, another website).
// Saved as confirmed, so they take seats like any confirmed online booking.
// ---------------------------------------------------------------------------
const TABLE_SOURCES = ["phone", "walk_in", "offsite"] as const;
const randomRef = (prefix: string) =>
  `EPK-${prefix}-${Array.from({ length: 5 }, () => "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[Math.floor(Math.random() * 32)]).join("")}`;

adminRouter.post("/bookings/tables", async (req, res) => {
  const body = z
    .object({
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      timeSlot: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use HH:MM, e.g. 19:00"),
      partySize: z.number().int().min(1).max(500),
      guestName: Name,
      phone: Text(50),
      email: Text(200).optional(),
      notes: Text(2000).optional(),
      source: z.enum(TABLE_SOURCES),
    })
    .parse(req.body);
  const rules = (await loadSettings()).restaurant;
  const saveIfSeatsLeft = <T>(save: (tx: Parameters<Parameters<typeof db.transaction>[0]>[0]) => Promise<T>) =>
    db.transaction(async (tx) => {
      // Same lock and count as a website table request.
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`epk-tables-${body.date}`}))`);
      const left = seatsLeftFor(body.timeSlot, await seatedOn(tx, body.date, rules.maxCoversPerSlot), rules);
      if (left < body.partySize)
        throw new HttpError(409, "unavailable", `Only ${left} seats are free at ${body.timeSlot}. Choose another time or a smaller group.`);
      return save(tx);
    });
  for (let attempt = 0; attempt < 5; attempt++) {
    const reference = randomRef("T");
    if (await db.query.tableBookings.findFirst({ where: eq(tableBookings.reference, reference) })) continue;
    const [b] = await saveIfSeatsLeft((tx) => tx
      .insert(tableBookings)
      .values({
        reference,
        date: body.date,
        timeSlot: body.timeSlot,
        partySize: body.partySize,
        guestName: body.guestName,
        phone: body.phone,
        email: body.email ?? "",
        notes: body.notes ?? "",
        source: body.source,
        status: "confirmed",
        decidedBy: req.user!.id,
        decidedAt: new Date(),
      })
      .returning());
    res.status(201).json((await loadTableBookings(eq(tableBookings.id, b.id), 1, 0))[0]);
    return;
  }
  throw new HttpError(500, "server_error", "Could not make a booking reference. Please try again.");
});

// ---------------------------------------------------------------------------
// Dashboard home: today's brief, reminders and stats; the calendar.
// ---------------------------------------------------------------------------
const addDaysIso = (d: string, n: number) => {
  const t = new Date(`${d}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
};
const dayRange = (from: string, toExclusive: string) => {
  const out: string[] = [];
  for (let d = from; d < toExclusive; d = addDaysIso(d, 1)) out.push(d);
  return out;
};
const NOT_CANCELLED = ["pending", "confirmed", "expired"] as const;

// Everything staff need at a glance today, plus bookings still waiting for an answer.
adminRouter.get("/brief", async (_req, res) => {
  const today = windhoekToday();
  const tomorrow = addDaysIso(today, 1);
  const confirmed = eq(roomBookings.status, "confirmed");
  const [arrivals, departures, inHouse, arrivalsTomorrow, unconfirmedRooms] = await Promise.all([
    loadRoomBookings(and(confirmed, eq(roomBookings.checkIn, today)), [asc(roomBookings.guestName)], 100, 0),
    loadRoomBookings(and(confirmed, eq(roomBookings.checkOut, today)), [asc(roomBookings.guestName)], 100, 0),
    loadRoomBookings(and(confirmed, lte(roomBookings.checkIn, today), gt(roomBookings.checkOut, today)), [asc(roomBookings.checkOut)], 200, 0),
    loadRoomBookings(and(confirmed, eq(roomBookings.checkIn, tomorrow)), [asc(roomBookings.guestName)], 100, 0),
    loadRoomBookings(inArray(roomBookings.status, ["pending", "expired"]), [asc(roomBookings.checkIn)], 20, 0),
  ]);
  const [tablesToday, unconfirmedTables] = await Promise.all([
    loadTableBookings(and(eq(tableBookings.date, today), inArray(tableBookings.status, ["pending", "confirmed"])), 200, 0),
    loadTableBookings(and(eq(tableBookings.status, "pending"), gte(tableBookings.date, today)), 20, 0),
  ]);
  const [[{ rooms: totalRooms }], offsiteTonight, [{ unconfirmedRoomCount }], [{ unconfirmedTableCount }]] = await Promise.all([
    db.select({ rooms: sql<number>`coalesce(sum(${roomTypes.totalUnits}), 0)::int` }).from(roomTypes).where(eq(roomTypes.isActive, true)),
    loadBlocked(and(lte(blockedDates.startDate, today), gt(blockedDates.endDate, today))),
    db.select({ unconfirmedRoomCount: count() }).from(roomBookings).where(inArray(roomBookings.status, ["pending", "expired"])),
    db.select({ unconfirmedTableCount: count() }).from(tableBookings).where(and(eq(tableBookings.status, "pending"), gte(tableBookings.date, today))),
  ]);
  const offsiteUnits = offsiteTonight.filter((b) => b.source === "offsite").reduce((n, b) => n + b.units, 0);
  const blockedUnits = offsiteTonight.filter((b) => b.source !== "offsite").reduce((n, b) => n + b.units, 0);
  res.json({
    date: today,
    totalRooms,
    roomsOccupiedTonight: inHouse.length + offsiteUnits,
    roomsBlockedTonight: blockedUnits,
    guestsInHouse: inHouse.reduce((n, b) => n + b.guests, 0),
    arrivals,
    departures,
    arrivalsTomorrow: arrivalsTomorrow.length,
    arrivalsTomorrowList: arrivalsTomorrow,
    offsiteTonight: offsiteTonight.filter((b) => b.source === "offsite"),
    tablesToday,
    coversToday: tablesToday.filter((b) => b.status === "confirmed").reduce((n, b) => n + b.partySize, 0),
    mealsDue: await loadOrders(inArray(foodOrders.status, [...OPEN_ORDERS]), 50),
    unconfirmed: { rooms: unconfirmedRooms, tables: unconfirmedTables, roomCount: unconfirmedRoomCount, tableCount: unconfirmedTableCount },
  });
});

// Numbers over the last N days (today included), with one point per day for the charts.
adminRouter.get("/stats", async (req, res) => {
  const { days } = z.object({ days: z.coerce.number().int().refine((d) => [7, 30, 90, 365].includes(d)).default(30) }).parse(req.query);
  const to = addDaysIso(windhoekToday(), 1); // exclusive
  const from = addDaysIso(to, -days);
  const dates = dayRange(from, to);
  const createdDay = sql<string>`to_char((${roomBookings.createdAt} at time zone 'Africa/Windhoek')::date, 'YYYY-MM-DD')`;

  const [visits, requests, stays, blocks, tables, [{ rooms: totalRooms }]] = await Promise.all([
    db.select({ day: sql<string>`to_char(${siteVisits.day}, 'YYYY-MM-DD')`, views: sql<number>`sum(${siteVisits.views})::int`, sessions: sql<number>`sum(${siteVisits.sessions})::int` })
      .from(siteVisits).where(and(gte(siteVisits.day, from), lt(siteVisits.day, to))).groupBy(siteVisits.day),
    db.select({ day: createdDay, n: count() }).from(roomBookings)
      .where(and(sql`(${roomBookings.createdAt} at time zone 'Africa/Windhoek')::date >= ${from}`, sql`(${roomBookings.createdAt} at time zone 'Africa/Windhoek')::date < ${to}`))
      .groupBy(createdDay),
    db.select({ checkIn: roomBookings.checkIn, checkOut: roomBookings.checkOut }).from(roomBookings)
      .where(and(eq(roomBookings.status, "confirmed"), lt(roomBookings.checkIn, to), gt(roomBookings.checkOut, from))),
    db.select({ startDate: blockedDates.startDate, endDate: blockedDates.endDate, units: blockedDates.units }).from(blockedDates)
      .where(and(eq(blockedDates.source, "offsite"), lt(blockedDates.startDate, to), gt(blockedDates.endDate, from))),
    db.select({ date: tableBookings.date, partySize: tableBookings.partySize }).from(tableBookings)
      .where(and(eq(tableBookings.status, "confirmed"), gte(tableBookings.date, from), lt(tableBookings.date, to))),
    db.select({ rooms: sql<number>`coalesce(sum(${roomTypes.totalUnits}), 0)::int` }).from(roomTypes).where(eq(roomTypes.isActive, true)),
  ]);

  const series = dates.map((date) => {
    const v = visits.find((x) => x.day === date);
    const roomsBooked =
      stays.filter((b) => b.checkIn <= date && date < b.checkOut).length +
      blocks.filter((b) => b.startDate <= date && date < b.endDate).reduce((n, b) => n + b.units, 0);
    const t = tables.filter((x) => x.date === date);
    return {
      date,
      views: v?.views ?? 0,
      sessions: v?.sessions ?? 0,
      roomRequests: requests.find((x) => x.day === date)?.n ?? 0,
      roomsBooked,
      tableBookings: t.length,
      covers: t.reduce((n, x) => n + x.partySize, 0),
    };
  });
  const sum = (k: keyof (typeof series)[number]) => series.reduce((n, d) => n + (d[k] as number), 0);
  const roomNights = sum("roomsBooked");
  res.json({
    days,
    from,
    to,
    totalRooms,
    totals: {
      views: sum("views"),
      sessions: sum("sessions"),
      roomRequests: sum("roomRequests"),
      roomNights,
      occupancy: totalRooms ? Math.round((roomNights / (totalRooms * days)) * 1000) / 10 : 0, // percent
      tableBookings: sum("tableBookings"),
      covers: sum("covers"),
    },
    series,
  });
});

// Everything on the calendar between two dates (to is exclusive): room stays that touch
// the range, table bookings, and blocked or off-site rooms. Declined and cancelled are left out.
adminRouter.get("/calendar", async (req, res) => {
  const { from, to } = z
    .object({ from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) })
    .refine((q) => q.from < q.to && dayRange(q.from, q.to).length <= 62, { message: "Ask for at most 62 days.", path: ["to"] })
    .parse(req.query);
  const [rooms, tables, blocks, [{ rooms: totalRooms }], tableBlockRows] = await Promise.all([
    loadRoomBookings(
      and(inArray(roomBookings.status, [...NOT_CANCELLED]), lte(roomBookings.checkIn, to), gte(roomBookings.checkOut, from)),
      [asc(roomBookings.checkIn)], 1000, 0,
    ),
    loadTableBookings(and(inArray(tableBookings.status, [...NOT_CANCELLED]), gte(tableBookings.date, from), lt(tableBookings.date, to)), 1000, 0),
    loadBlocked(and(lt(blockedDates.startDate, to), gt(blockedDates.endDate, from))),
    db.select({ rooms: sql<number>`coalesce(sum(${roomTypes.totalUnits}), 0)::int` }).from(roomTypes).where(eq(roomTypes.isActive, true)),
    loadTableBlocks(from, to),
  ]);
  res.json({ from, to, totalRooms, rooms, tables, blocks, tableBlocks: tableBlockRows });
});
