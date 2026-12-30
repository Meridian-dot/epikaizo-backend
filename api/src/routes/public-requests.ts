// Requests from the public website (epikaizo-frontend src/lib/api.ts). No login.
//   POST /public/bookings/rooms           room booking request  -> 201 { reference, status: "pending", ... }
//   POST /public/bookings/tables          table booking request -> 201 { reference, status: "pending", ... }
//   POST /public/event-enquiries          meetings & events     -> 201 { reference, status: "new" }
//   GET  /public/restaurant/slots?date=&partySize=   start times with seats left
//   GET  /public/rooms/:id/availability?from=&to=   same as /rooms/:id/availability
// Every request waits for staff to confirm it in the dashboard. Nothing is paid online.
//   POST /public/orders                   food order            -> 201 { reference, status: "received", total }
//   GET  /public/free-rooms?from=&to=     rooms free per type, and how many can take a queen bed
import { Router } from "express";
import { and, asc, eq, gt, inArray, lte, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db/index.js";
import { eventEnquiries, foodOrders, roomBookings, roomSetups, roomTypes, siteSettings, tableBlocks, tableBookings } from "../db/schema.js";
import { addDays, isIsoDate, nightsBetween, todayInWindhoek } from "../lib/dates.js";
import { isUniqueViolation, makeReference } from "../lib/references.js";
import { limitRequests } from "../lib/rate-limit.js";
import { DEFAULT_SETTINGS, SiteSettingsSchema, type SiteSettings } from "../lib/settings.js";
import { emailNewRequest, orderDetails, roomDetails, tableDetails } from "../lib/booking-emails.js";
import { HttpError } from "../middleware/errors.js";
import { isRoomNumber, ROOM_COUNT } from "../lib/rooms.js";
import { describeLines, loadAndPrice, OrderLineInput } from "../services/orders.js";
import { freeRoomsByBed, getRoomAvailability, minAvailable, PENDING_HOLD_HOURS } from "../services/availability.js";
import { blocksAsSeated, seatsLeftFor, slotsForDay, startTimes, toMinutes, type SeatedBooking } from "../services/tables.js";

export const publicRequestsRouter = Router();

publicRequestsRouter.use((_req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});

// At most 40 form submissions every 10 minutes per address. The website sends its guests' forms from its own
// server, so many guests can share one address: keep this well above what one evening brings in.
const formLimit = limitRequests(40, 10 * 60_000);

const MAX_STAY_NIGHTS = 30;
const BOOK_AHEAD_DAYS = 365;

// ---------- Shared input rules ----------

const isoDate = z.string().refine(isIsoDate, "Use a real date, YYYY-MM-DD");
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use HH:MM, e.g. 19:00");
const name = z.string().trim().min(2, "Please tell us your name.").max(120);
const phone = z
  .string()
  .trim()
  .max(50)
  .refine((p) => p.replace(/\D/g, "").length >= 7, "Please give a phone number we can reach you on.");
const email = z.string().trim().toLowerCase().max(200).email("Please give a valid email address.");
const optionalEmail = z.union([z.literal(""), email]).optional().default("");
const notes = (max: number) => z.string().trim().max(max).optional().default("");

export async function loadSettings(): Promise<SiteSettings> {
  const row = await db.query.siteSettings.findFirst({ where: eq(siteSettings.id, 1) });
  return row ? SiteSettingsSchema.parse(row.data) : DEFAULT_SETTINGS;
}

/** The time now in Windhoek as minutes after midnight. */
function minutesNowInWindhoek(now = new Date()): number {
  const hhmm = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Windhoek",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(now);
  return toMinutes(hhmm);
}

/** Tries a few references in case of the (very rare) clash with an existing one. */
async function withFreshReference<T>(prefix: "R" | "T" | "E" | "F", save: (reference: string) => Promise<T>): Promise<T> {
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      return await save(makeReference(prefix));
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
    }
  }
  throw new HttpError(500, "server_error", "Could not make a booking reference. Please try again.");
}

// ---------- Room bookings ----------

const RoomBookingBody = z
  .object({
    roomTypeId: z.number().int().positive(),
    setupId: z.number().int().positive(),
    checkIn: isoDate,
    checkOut: isoDate,
    guests: z.number().int().min(1).max(20),
    childrenUnder12: z.number().int().min(0).max(20).optional().default(0),
    guestName: name,
    email,
    phone,
    notes: notes(2000),
  })
  .refine((b) => b.checkOut > b.checkIn, { message: "Check-out must be at least one day after check-in.", path: ["checkOut"] })
  .refine((b) => b.checkIn >= todayInWindhoek(), { message: "Check-in can't be in the past.", path: ["checkIn"] })
  .refine((b) => b.checkIn <= addDays(todayInWindhoek(), BOOK_AHEAD_DAYS), {
    message: "We take bookings up to a year ahead.",
    path: ["checkIn"],
  })
  .refine((b) => nightsBetween(b.checkIn, b.checkOut) <= MAX_STAY_NIGHTS, {
    message: `For stays longer than ${MAX_STAY_NIGHTS} nights, please call us.`,
    path: ["checkOut"],
  });

publicRequestsRouter.post("/bookings/rooms", formLimit, async (req, res) => {
  const body = RoomBookingBody.parse(req.body);
  const people = body.guests + body.childrenUnder12;
  const nights = nightsBetween(body.checkIn, body.checkOut);

  const booking = await db.transaction(async (tx) => {
    // Lock this room type until the booking is saved, so two guests asking for the
    // last room at the same moment are handled one after the other.
    const [room] = await tx
      .select({ id: roomTypes.id, name: roomTypes.name, isActive: roomTypes.isActive })
      .from(roomTypes)
      .where(eq(roomTypes.id, body.roomTypeId))
      .for("update");
    if (!room || !room.isActive) throw new HttpError(404, "not_found", "That room is no longer available. Please choose another.");

    const setup = await tx.query.roomSetups.findFirst({
      where: and(eq(roomSetups.id, body.setupId), eq(roomSetups.roomTypeId, room.id), eq(roomSetups.isActive, true)),
    });
    if (!setup) throw new HttpError(400, "invalid_input", "Please choose a room setup.", { setupId: ["Choose a setup for this room."] });
    if (people > setup.maxGuests) {
      throw new HttpError(
        400,
        "invalid_input",
        `The ${setup.name} setup sleeps at most ${setup.maxGuests}, including children. Please choose a bigger setup, or book two rooms.`,
        { guests: [`At most ${setup.maxGuests} people, including children.`] },
      );
    }

    const availability = await getRoomAvailability(tx, room.id, body.checkIn, body.checkOut);
    if (!availability || minAvailable(availability.nights) < 1) {
      const full = availability?.nights.find((n) => n.available < 1)?.date;
      throw new HttpError(
        409,
        "unavailable",
        full
          ? `Sorry, this room is fully booked on the night of ${full}. Please try other dates or another room.`
          : "Sorry, this room is fully booked for those dates. Please try other dates or another room.",
      );
    }

    const pricePerNight = setup.pricePerNight;
    const totalPrice = Math.round(pricePerNight * nights * 100) / 100;
    const expiresAt = new Date(Date.now() + PENDING_HOLD_HOURS * 3_600_000);

    return withFreshReference("R", async (reference) => {
      const [saved] = await tx
        .insert(roomBookings)
        .values({
          reference,
          roomTypeId: room.id,
          setupId: setup.id,
          pricePerNight,
          totalPrice,
          checkIn: body.checkIn,
          checkOut: body.checkOut,
          guests: body.guests,
          childrenUnder12: body.childrenUnder12,
          guestName: body.guestName,
          email: body.email,
          phone: body.phone,
          notes: body.notes,
          status: "pending",
          expiresAt,
        })
        .returning();
      return { saved, roomName: room.name, setupName: setup.name };
    });
  });

  // Sent in the background: a slow or failed email never holds up or loses a booking.
  void emailNewRequest({
    type: "room",
    reference: booking.saved.reference,
    guestName: booking.saved.guestName,
    email: booking.saved.email,
    phone: booking.saved.phone,
    notes: booking.saved.notes,
    path: `/admin/bookings/rooms/${booking.saved.id}`,
    details: roomDetails({ ...booking.saved, roomName: booking.roomName, setupName: booking.setupName }),
  });
  res.status(201).json({
    reference: booking.saved.reference,
    status: "pending",
    roomTypeName: booking.roomName,
    setupName: booking.setupName,
    checkIn: booking.saved.checkIn,
    checkOut: booking.saved.checkOut,
    nights,
    guests: booking.saved.guests,
    childrenUnder12: booking.saved.childrenUnder12,
    pricePerNight: booking.saved.pricePerNight,
    totalPrice: booking.saved.totalPrice,
    expiresAt: booking.saved.expiresAt,
  });
});

// Same as GET /rooms/:id/availability, under /public for the website.
const AvailabilityQuery = z
  .object({ from: isoDate, to: isoDate })
  .refine((q) => q.from < q.to, { message: "'to' must be after 'from'", path: ["to"] })
  .refine((q) => q.from >= todayInWindhoek(), { message: "'from' cannot be in the past", path: ["from"] })
  .refine((q) => nightsBetween(q.from, q.to) <= 90, { message: "Ask for at most 90 nights at a time", path: ["to"] });

publicRequestsRouter.get("/rooms/:id/availability", async (req, res) => {
  const { id } = z.object({ id: z.coerce.number().int().positive() }).parse(req.params);
  const { from, to } = AvailabilityQuery.parse(req.query);
  const result = await getRoomAvailability(db, id, from, to);
  if (!result) throw new HttpError(404, "not_found", "Room not found");
  res.json({ roomTypeId: result.roomTypeId, from, to, nights: result.nights });
});

// Free rooms of every type for a whole stay. A room can be made up in any of its type's setups,
// so this also says how many of the free rooms can still take a queen bed.
publicRequestsRouter.get("/free-rooms", async (req, res) => {
  const { from, to } = AvailabilityQuery.parse(req.query);
  const types = await db.query.roomTypes.findMany({
    where: eq(roomTypes.isActive, true),
    orderBy: [asc(roomTypes.sortOrder)],
    with: { setups: { where: and(eq(roomSetups.isActive, true), eq(roomSetups.onRequest, false)) } },
  });
  const rooms = [];
  for (const t of types) {
    const a = await getRoomAvailability(db, t.id, from, to);
    rooms.push({ roomTypeId: t.id, name: t.name, available: a ? minAvailable(a.nights) : 0, setupNames: t.setups.map((s) => s.name) });
  }
  const { total, queen } = freeRoomsByBed(rooms);
  res.json({ from, to, total, queen, rooms: rooms.map(({ roomTypeId, name, available }) => ({ roomTypeId, name, available })) });
});

// ---------- Table bookings ----------

/** What takes seats on a date: pending and confirmed bookings from any source, and seats staff blocked. */
export async function seatedOn(dbOrTx: Pick<typeof db, "select">, day: string, allSeats: number): Promise<SeatedBooking[]> {
  const blocks = await dbOrTx
    .select({ startTime: tableBlocks.startTime, endTime: tableBlocks.endTime, seats: tableBlocks.seats })
    .from(tableBlocks)
    .where(and(lte(tableBlocks.startDate, day), gt(tableBlocks.endDate, day)));
  const bookings = await dbOrTx
    .select({ timeSlot: tableBookings.timeSlot, partySize: tableBookings.partySize })
    .from(tableBookings)
    .where(and(eq(tableBookings.date, day), inArray(tableBookings.status, ["pending", "confirmed"])));
  return [...bookings, ...blocksAsSeated(blocks, allSeats)];
}

/** Start times still open for booking today: only later than now. */
function isPastTime(day: string, t: string): boolean {
  return day === todayInWindhoek() && toMinutes(t) <= minutesNowInWindhoek();
}

const SlotsQuery = z.object({
  date: isoDate,
  partySize: z.coerce.number().int().min(1).max(500).optional().default(2),
});

publicRequestsRouter.get("/restaurant/slots", async (req, res) => {
  const { date, partySize } = SlotsQuery.parse(req.query);
  if (date < todayInWindhoek()) throw new HttpError(400, "invalid_input", "That date has passed.", { date: ["Choose today or later."] });
  const rules = (await loadSettings()).restaurant;
  const slots = slotsForDay(await seatedOn(db, date, rules.maxCoversPerSlot), rules, partySize).map((s) =>
    isPastTime(date, s.time) ? { ...s, available: false } : s,
  );
  res.json({ date, partySize, slots });
});

const TableBookingBody = z.object({
  date: isoDate,
  timeSlot: time,
  partySize: z.number().int().min(1).max(500),
  guestName: name,
  email,
  phone,
  notes: notes(2000),
  preOrder: z.array(OrderLineInput).max(50).optional().default([]),
});

publicRequestsRouter.post("/bookings/tables", formLimit, async (req, res) => {
  const body = TableBookingBody.parse(req.body);
  const settings = await loadSettings();
  const rules = settings.restaurant;

  if (body.date < todayInWindhoek()) throw new HttpError(400, "invalid_input", "That date has passed.", { date: ["Choose today or later."] });
  if (body.date > addDays(todayInWindhoek(), 180))
    throw new HttpError(400, "invalid_input", "We take table bookings up to 6 months ahead.", { date: ["Choose a date within 6 months."] });
  if (!startTimes(rules).includes(body.timeSlot))
    throw new HttpError(409, "closed", `Please choose a time between ${rules.openingTime} and ${rules.closingTime}, every ${rules.slotMinutes} minutes.`);
  if (isPastTime(body.date, body.timeSlot))
    throw new HttpError(400, "invalid_input", "That time has already passed today. Please choose a later time.", { timeSlot: ["Choose a later time."] });
  if (body.partySize > rules.maxCoversPerSlot)
    throw new HttpError(400, "invalid_input", `For groups larger than ${rules.maxCoversPerSlot}, please call us or send an events enquiry.`, {
      partySize: [`At most ${rules.maxCoversPerSlot} online.`],
    });

  let preOrder: Awaited<ReturnType<typeof loadAndPrice>> | null = null;
  if (body.preOrder.length) {
    const minutesAhead = nightsBetween(todayInWindhoek(), body.date) * 1440 + toMinutes(body.timeSlot) - minutesNowInWindhoek();
    if (minutesAhead < rules.preOrderNoticeMinutes) {
      throw new HttpError(
        409,
        "too_late",
        `Pre-orders need at least ${Math.round(rules.preOrderNoticeMinutes / 60)} hours' notice. Please book the table without the pre-order and order when you arrive.`,
      );
    }
    preOrder = await loadAndPrice(body.preOrder);
  }

  const { saved, order } = await db.transaction(async (tx) => {
    // One booking at a time per date, so two parties can't both take the last seats.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`epk-tables-${body.date}`}))`);
    const left = seatsLeftFor(body.timeSlot, await seatedOn(tx, body.date, rules.maxCoversPerSlot), rules);
    if (left < body.partySize) {
      throw new HttpError(
        409,
        "unavailable",
        left > 0
          ? `Sorry, only ${left} seats are free at ${body.timeSlot}. Please choose another time.`
          : `Sorry, ${body.timeSlot} is fully booked. Please choose another time.`,
      );
    }
    const saved = await withFreshReference("T", async (reference) => {
      const [row] = await tx
        .insert(tableBookings)
        .values({
          reference,
          date: body.date,
          timeSlot: body.timeSlot,
          partySize: body.partySize,
          guestName: body.guestName,
          email: body.email,
          phone: body.phone,
          notes: body.notes,
          status: "pending",
          source: "website",
        })
        .returning();
      return row;
    });
    if (!preOrder) return { saved, order: null };
    const order = await withFreshReference("F", async (reference) => {
      const [row] = await tx
        .insert(foodOrders)
        .values({
          reference,
          type: "table",
          tableBookingId: saved.id,
          items: preOrder.items,
          subtotal: preOrder.subtotal,
          total: preOrder.subtotal,
          paymentMethod: "cash",
          guestName: saved.guestName,
          phone: saved.phone,
          email: saved.email,
          estimatedReadyAt: new Date(`${saved.date}T${body.timeSlot}:00+02:00`), // Windhoek is UTC+2 all year
        })
        .returning();
      return row;
    });
    return { saved, order };
  });

  void emailNewRequest({
    type: "table",
    reference: saved.reference,
    guestName: saved.guestName,
    email: saved.email,
    phone: saved.phone,
    notes: saved.notes,
    path: `/admin/bookings/tables/${saved.id}`,
    details: [...tableDetails(saved), ...(order ? [["Food ordered ahead", describeLines(order.items)] as [string, string]] : [])],
  });

  res.status(201).json({
    reference: saved.reference,
    status: "pending",
    date: saved.date,
    timeSlot: saved.timeSlot.slice(0, 5),
    partySize: saved.partySize,
    preOrder: order ? { reference: order.reference, total: order.total } : null,
  });
});

// ---------- Food orders ----------

const FoodOrderBody = z
  .object({
    fulfilment: z.enum(["room-service", "collection"]),
    roomNumber: z.union([z.string().trim().max(10), z.null()]).optional().default(null),
    items: z.array(OrderLineInput).min(1, "Please add something to your order.").max(50),
    paymentMethod: z.enum(["cash", "card"]).optional().default("cash"),
    guestName: name,
    phone,
    email: optionalEmail,
    notes: notes(1000),
  })
  .refine((b) => b.fulfilment === "collection" || isRoomNumber(b.roomNumber ?? ""), {
    message: `Please give your room number, 1 to ${ROOM_COUNT}.`,
    path: ["roomNumber"],
  });

publicRequestsRouter.post("/orders", formLimit, async (req, res) => {
  const body = FoodOrderBody.parse(req.body);
  const { ordering } = await loadSettings();
  const toRoom = body.fulfilment === "room-service";
  const hours = toRoom ? ordering.roomService : ordering.collection;
  const now = minutesNowInWindhoek();
  if (now < toMinutes(hours.from) || now >= toMinutes(hours.to))
    throw new HttpError(409, "closed", `The kitchen takes these orders from ${hours.from} to ${hours.to}. Please order then, or call us.`);

  const { items, subtotal } = await loadAndPrice(body.items);
  const deliveryFee = toRoom ? ordering.roomService.deliveryFee : 0;
  const order = await withFreshReference("F", async (reference) => {
    const [row] = await db
      .insert(foodOrders)
      .values({
        reference,
        type: toRoom ? "room_service" : "collection",
        roomNumber: toRoom ? String(Number(body.roomNumber)) : null,
        items,
        subtotal,
        deliveryFee,
        total: Math.round((subtotal + deliveryFee) * 100) / 100,
        paymentMethod: body.paymentMethod,
        guestName: body.guestName,
        phone: body.phone,
        email: body.email,
        notes: body.notes,
      })
      .returning();
    return row;
  });
  void emailNewRequest({
    type: "order",
    reference: order.reference,
    guestName: order.guestName,
    email: order.email,
    phone: order.phone,
    notes: order.notes,
    path: "/admin/orders",
    details: orderDetails(order),
  });
  res.status(201).json({ reference: order.reference, status: order.status, subtotal, deliveryFee, total: order.total, prepMinutes: ordering.prepMinutes });
});

// ---------- Meetings & events enquiries ----------

const EnquiryBody = z.object({
  guestName: name,
  organisation: z.string().trim().max(200).optional().default(""),
  email: optionalEmail,
  phone,
  date: z.union([isoDate, z.null()]).optional().default(null),
  people: z.union([z.number().int().min(1).max(5000), z.null()]).optional().default(null),
  message: z.string().trim().min(1, "Please tell us a little about your event.").max(4000),
});

publicRequestsRouter.post("/event-enquiries", formLimit, async (req, res) => {
  const body = EnquiryBody.parse(req.body);
  if (body.date && body.date < todayInWindhoek())
    throw new HttpError(400, "invalid_input", "That date has passed.", { date: ["Choose today or later."] });
  const saved = await withFreshReference("E", async (reference) => {
    const [row] = await db
      .insert(eventEnquiries)
      .values({
        reference,
        guestName: body.guestName,
        organisation: body.organisation,
        email: body.email,
        phone: body.phone,
        eventDate: body.date,
        people: body.people,
        message: body.message,
      })
      .returning();
    return row;
  });
  void emailNewRequest({
    type: "event",
    reference: saved.reference,
    guestName: saved.guestName,
    email: saved.email,
    phone: saved.phone,
    notes: saved.message,
    path: "/admin/enquiries",
    details: [
      ["Organisation", saved.organisation || "Not given"],
      ["Date", saved.eventDate ?? "Not decided"],
      ["People", saved.people ? String(saved.people) : "Not given"],
    ],
  });
  res.status(201).json({ reference: saved.reference, status: "new" });
});

// Staff list and mark enquiries in GET/PATCH /admin/event-enquiries (routes/admin-requests.ts).
