// The database tables, written in TypeScript.
// Change this file, then run `npm run db:generate` to create a migration
// and `npm run db:migrate` to apply it.
import { relations } from "drizzle-orm";
import {
  boolean,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  serial,
  text,
  time,
  timestamp,
} from "drizzle-orm/pg-core";

// ---------- Shared value lists ----------

export const bookingStatus = pgEnum("booking_status", [
  "pending",
  "confirmed",
  "declined",
  "cancelled",
  "expired",
]);

export const adminRole = pgEnum("admin_role", ["manager", "staff"]);

const timestamps = {
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
};

// ---------- Admin users ----------

export const adminUsers = pgTable("admin_users", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  // Staff log in with a username (the dashboard asks for one). Email is optional.
  username: text("username").notNull().unique(),
  email: text("email").unique(),
  passwordHash: text("password_hash").notNull(),
  role: adminRole("role").notNull().default("staff"),
  ...timestamps,
});

// One row per logged-in browser. The cookie holds a random token;
// only its SHA-256 hash is stored here, so a database leak can't be used to log in.
export const adminSessions = pgTable("admin_sessions", {
  tokenHash: text("token_hash").primaryKey(),
  userId: integer("user_id")
    .notNull()
    .references(() => adminUsers.id, { onDelete: "cascade" }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: timestamps.createdAt,
});

// Website settings the dashboard edits (contact details, hours, ordering).
// One row only. Stored as JSON in the dashboard's SiteSettings shape.
export const siteSettings = pgTable("site_settings", {
  id: integer("id").primaryKey().default(1),
  data: jsonb("data").notNull(),
  updatedAt: timestamps.updatedAt,
});

// ---------- Rooms ----------

export const roomTypes = pgTable("room_types", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(), // used in URLs: /rooms/family-suite
  description: text("description").notNull().default(""),
  // Price per night in Namibian dollars.
  pricePerNight: numeric("price_per_night", { precision: 10, scale: 2, mode: "number" }).notNull(),
  maxGuests: integer("max_guests").notNull(),
  // How many physical rooms of this type the guesthouse has.
  totalUnits: integer("total_units").notNull(),
  isActive: boolean("is_active").notNull().default(true),
  sortOrder: integer("sort_order").notNull().default(0),
  ...timestamps,
});

// Ways a room type can be set up, each with its own price
// (e.g. "Double" N$ 850, "Double + extra bed" N$ 1,050). This is where the owner sets prices.
// room_types.price_per_night and max_guests are kept in step automatically:
// the cheapest active setup's price, and the most guests any active setup allows.
export const roomSetups = pgTable("room_setups", {
  id: serial("id").primaryKey(),
  roomTypeId: integer("room_type_id")
    .notNull()
    .references(() => roomTypes.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  maxGuests: integer("max_guests").notNull(),
  pricePerNight: numeric("price_per_night", { precision: 10, scale: 2, mode: "number" }).notNull(),
  // Shown on the website, but only booked by phone or in person.
  onRequest: boolean("on_request").notNull().default(false),
  isActive: boolean("is_active").notNull().default(true),
  sortOrder: integer("sort_order").notNull().default(0),
});

export const amenities = pgTable("amenities", {
  id: serial("id").primaryKey(),
  name: text("name").notNull().unique(),
  icon: text("icon"), // icon name for the frontend, e.g. "wifi"
});

// Which amenities each room type has (many-to-many).
export const roomTypeAmenities = pgTable(
  "room_type_amenities",
  {
    roomTypeId: integer("room_type_id")
      .notNull()
      .references(() => roomTypes.id, { onDelete: "cascade" }),
    amenityId: integer("amenity_id")
      .notNull()
      .references(() => amenities.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.roomTypeId, t.amenityId] })],
);

// ---------- Restaurant menu ----------

export const menuCategories = pgTable("menu_categories", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  sortOrder: integer("sort_order").notNull().default(0),
  // "food" or "drinks": decides which labels the dashboard offers (Vegan... or Alcohol-free...).
  kind: text("kind").notNull().default("food"),
});

export const menuItems = pgTable("menu_items", {
  id: serial("id").primaryKey(),
  categoryId: integer("category_id")
    .notNull()
    .references(() => menuCategories.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  description: text("description").notNull().default(""),
  price: numeric("price", { precision: 10, scale: 2, mode: "number" }).notNull(),
  dietaryTags: text("dietary_tags").array().notNull().default([]), // e.g. ["vegetarian"]
  isAvailable: boolean("is_available").notNull().default(true),
  sortOrder: integer("sort_order").notNull().default(0),
  // Choices the guest picks one of, e.g. ["Chips", "Pap", "Rice"]. Empty = no choice.
  sideOptions: text("side_options").array().notNull().default([]),
  ...timestamps,
});

// ---------- Photos (rooms, menu items, or the general gallery) ----------

export const photos = pgTable("photos", {
  id: serial("id").primaryKey(),
  url: text("url").notNull(),
  alt: text("alt").notNull().default(""),
  sortOrder: integer("sort_order").notNull().default(0),
  roomTypeId: integer("room_type_id").references(() => roomTypes.id, { onDelete: "cascade" }),
  menuItemId: integer("menu_item_id").references(() => menuItems.id, { onDelete: "cascade" }),
  isGallery: boolean("is_gallery").notNull().default(false),
  createdAt: timestamps.createdAt,
});

// ---------- Room bookings ----------
// A stay occupies the nights from checkIn up to, but NOT including, checkOut.
// So a guest leaving on the 5th and another arriving on the 5th do not clash.

export const roomBookings = pgTable(
  "room_bookings",
  {
    id: serial("id").primaryKey(),
    reference: text("reference").notNull().unique(), // shown to the guest, e.g. EPK-R-7K3Q9
    roomTypeId: integer("room_type_id")
      .notNull()
      .references(() => roomTypes.id),
    // The setup the guest chose (Single, Twin/Double, ...) and its price when they booked,
    // so a later price change in the dashboard doesn't change this booking.
    // Empty on bookings made before 15 Dec 2026.
    setupId: integer("setup_id").references(() => roomSetups.id),
    pricePerNight: numeric("price_per_night", { precision: 10, scale: 2, mode: "number" }),
    totalPrice: numeric("total_price", { precision: 10, scale: 2, mode: "number" }),
    checkIn: date("check_in").notNull(),
    checkOut: date("check_out").notNull(),
    guests: integer("guests").notNull(), // adults and older children
    childrenUnder12: integer("children_under_12").notNull().default(0),
    guestName: text("guest_name").notNull(),
    email: text("email").notNull(),
    phone: text("phone").notNull(),
    notes: text("notes").notNull().default(""),
    status: bookingStatus("status").notNull().default("pending"),
    // When a pending request stops holding the room (e.g. 48 hours after it was made).
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    decidedBy: integer("decided_by").references(() => adminUsers.id),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [index("room_bookings_lookup_idx").on(t.roomTypeId, t.checkIn, t.checkOut)],
);

// Rooms taken out of use (maintenance, walk-ins). Same rule as stays:
// startDate included, endDate not included.
export const blockedDates = pgTable("blocked_dates", {
  id: serial("id").primaryKey(),
  roomTypeId: integer("room_type_id")
    .notNull()
    .references(() => roomTypes.id, { onDelete: "cascade" }),
  startDate: date("start_date").notNull(),
  endDate: date("end_date").notNull(),
  units: integer("units").notNull().default(1),
  reason: text("reason").notNull().default(""),
  // "blocked" = out of use (repairs, painting). "offsite" = booked somewhere else
  // (phone, walk-in, Booking.com...). Both take the rooms out of availability the same way.
  source: text("source").notNull().default("blocked"),
  createdAt: timestamps.createdAt,
});

// ---------- Restaurant bookings ----------

// One row only: the restaurant's booking rules.
export const restaurantSettings = pgTable("restaurant_settings", {
  id: integer("id").primaryKey().default(1),
  openingTime: time("opening_time").notNull(), // "11:00"
  closingTime: time("closing_time").notNull(), // "22:00"
  slotMinutes: integer("slot_minutes").notNull().default(30),
  maxCoversPerSlot: integer("max_covers_per_slot").notNull(), // seats per time slot
  updatedAt: timestamps.updatedAt,
});

export const tableBookings = pgTable(
  "table_bookings",
  {
    id: serial("id").primaryKey(),
    reference: text("reference").notNull().unique(),
    date: date("date").notNull(),
    timeSlot: time("time_slot").notNull(),
    partySize: integer("party_size").notNull(),
    guestName: text("guest_name").notNull(),
    email: text("email").notNull(),
    phone: text("phone").notNull(),
    notes: text("notes").notNull().default(""),
    status: bookingStatus("status").notNull().default("pending"),
    // "website" = sent by a guest online. Anything else was entered by staff
    // ("phone", "walk_in", "offsite") and counts against the slot's seats the same way.
    source: text("source").notNull().default("website"),
    decidedBy: integer("decided_by").references(() => adminUsers.id),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [index("table_bookings_slot_idx").on(t.date, t.timeSlot)],
);

// Restaurant seats taken out of use (private function, repairs, closed for the day).
// Same date rule as blocked rooms: startDate included, endDate not included. On each of those
// days the seats are gone from startTime up to endTime.
export const tableBlocks = pgTable("table_blocks", {
  id: serial("id").primaryKey(),
  startDate: date("start_date").notNull(),
  endDate: date("end_date").notNull(),
  startTime: time("start_time").notNull(),
  endTime: time("end_time").notNull(),
  seats: integer("seats"), // empty = the whole restaurant
  reason: text("reason").notNull().default(""),
  createdAt: timestamps.createdAt,
});

// ---------- Food orders ----------
// Room service, collection, and dishes ordered ahead with a table booking.
export type StoredOrderLine = { menuItemId: number; name: string; quantity: number; side: string | null; notes: string; unitPrice: number; lineTotal: number };

export const foodOrders = pgTable(
  "food_orders",
  {
    id: serial("id").primaryKey(),
    reference: text("reference").notNull().unique(), // e.g. EPK-F-7K3Q9
    type: text("type").$type<"room_service" | "collection" | "table">().notNull(),
    status: text("status")
      .$type<"received" | "accepted" | "out_for_delivery" | "ready" | "completed" | "declined" | "cancelled">()
      .notNull()
      .default("received"),
    roomNumber: text("room_number"), // room service only
    tableBookingId: integer("table_booking_id").references(() => tableBookings.id, { onDelete: "cascade" }),
    // Names and prices are copied from the menu when the order is placed, so later menu edits don't change it.
    items: jsonb("items").$type<StoredOrderLine[]>().notNull(),
    subtotal: numeric("subtotal", { precision: 10, scale: 2, mode: "number" }).notNull(),
    deliveryFee: numeric("delivery_fee", { precision: 10, scale: 2, mode: "number" }).notNull().default(0),
    total: numeric("total", { precision: 10, scale: 2, mode: "number" }).notNull(),
    paymentMethod: text("payment_method").$type<"cash" | "card">().notNull(),
    guestName: text("guest_name").notNull(),
    phone: text("phone").notNull(),
    email: text("email").notNull().default(""),
    notes: text("notes").notNull().default(""),
    estimatedReadyAt: timestamp("estimated_ready_at", { withTimezone: true }),
    decidedBy: integer("decided_by").references(() => adminUsers.id),
    ...timestamps,
  },
  (t) => [index("food_orders_status_idx").on(t.status, t.createdAt)],
);

// ---------- Booking emails ----------
// One row per email the API tried to send, shown on the dashboard. The text itself is not stored.
export const emailLog = pgTable(
  "email_log",
  {
    id: serial("id").primaryKey(),
    kind: text("kind").notNull(), // "staff_alert" | "guest_received" | "guest_decision"
    reference: text("reference").notNull(), // the booking or enquiry it is about
    recipient: text("recipient").notNull(),
    subject: text("subject").notNull(),
    status: text("status").notNull(), // "sent" | "failed"
    error: text("error").notNull().default(""),
    createdAt: timestamps.createdAt,
  },
  (t) => [index("email_log_created_idx").on(t.createdAt)],
);

// ---------- Website visits (for the dashboard's stats) ----------
// One row per day and page. No IP addresses or cookies are stored:
// "visits" counts page views, "sessions" counts new browser sessions (first page of a visit).
export const siteVisits = pgTable(
  "site_visits",
  {
    day: date("day").notNull(),
    path: text("path").notNull(),
    views: integer("views").notNull().default(0),
    sessions: integer("sessions").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.day, t.path] })],
);

// ---------- Editable page text (home, about, contact) ----------

// Enquiries from the website's Meetings & Events page. Staff follow up by phone or email.
export const eventEnquiries = pgTable("event_enquiries", {
  id: serial("id").primaryKey(),
  reference: text("reference").notNull().unique(), // e.g. EPK-E-7K3Q9
  guestName: text("guest_name").notNull(),
  organisation: text("organisation").notNull().default(""),
  email: text("email").notNull().default(""),
  phone: text("phone").notNull(),
  eventDate: date("event_date"),
  people: integer("people"),
  message: text("message").notNull(),
  status: text("status").notNull().default("new"), // "new" | "handled"
  handledBy: integer("handled_by").references(() => adminUsers.id),
  handledAt: timestamp("handled_at", { withTimezone: true }),
  ...timestamps,
});

export const pageContent = pgTable("page_content", {
  key: text("key").primaryKey(), // "home" | "about" | "rooms" | "restaurant" | "events" | "contact"
  title: text("title").notNull(),
  // Plain-text version of the page (all sections joined). Kept for GET /content/:key.
  body: text("body").notNull(),
  subtitle: text("subtitle").notNull().default(""),
  // What the dashboard edits: [{ "heading": "...", "body": "..." }, ...]
  sections: jsonb("sections").$type<{ heading: string; body: string }[]>().notNull().default([]),
  updatedAt: timestamps.updatedAt,
});

// ---------- Relations (let us load a room with its amenities and photos in one query) ----------

export const roomTypesRelations = relations(roomTypes, ({ many }) => ({
  amenities: many(roomTypeAmenities),
  photos: many(photos),
  bookings: many(roomBookings),
  setups: many(roomSetups),
}));

export const roomSetupsRelations = relations(roomSetups, ({ one }) => ({
  roomType: one(roomTypes, { fields: [roomSetups.roomTypeId], references: [roomTypes.id] }),
}));

export const adminSessionsRelations = relations(adminSessions, ({ one }) => ({
  user: one(adminUsers, { fields: [adminSessions.userId], references: [adminUsers.id] }),
}));

export const amenitiesRelations = relations(amenities, ({ many }) => ({
  roomTypes: many(roomTypeAmenities),
}));

export const roomTypeAmenitiesRelations = relations(roomTypeAmenities, ({ one }) => ({
  roomType: one(roomTypes, { fields: [roomTypeAmenities.roomTypeId], references: [roomTypes.id] }),
  amenity: one(amenities, { fields: [roomTypeAmenities.amenityId], references: [amenities.id] }),
}));

export const photosRelations = relations(photos, ({ one }) => ({
  roomType: one(roomTypes, { fields: [photos.roomTypeId], references: [roomTypes.id] }),
  menuItem: one(menuItems, { fields: [photos.menuItemId], references: [menuItems.id] }),
}));

export const menuCategoriesRelations = relations(menuCategories, ({ many }) => ({
  items: many(menuItems),
}));

export const menuItemsRelations = relations(menuItems, ({ one, many }) => ({
  category: one(menuCategories, { fields: [menuItems.categoryId], references: [menuCategories.id] }),
  photos: many(photos),
}));

export const roomBookingsRelations = relations(roomBookings, ({ one }) => ({
  roomType: one(roomTypes, { fields: [roomBookings.roomTypeId], references: [roomTypes.id] }),
  setup: one(roomSetups, { fields: [roomBookings.setupId], references: [roomSetups.id] }),
}));
