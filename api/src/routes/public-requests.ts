// Requests from the public website (epikaizo-frontend src/lib/api.ts). No login.
//   POST /public/bookings/rooms           room booking request  -> 201 { reference, status: "pending", ... }
//   POST /public/bookings/tables          table booking request -> 201 { reference, status: "pending", ... }
//   POST /public/event-enquiries          meetings & events     -> 201 { reference, status: "new" }
//   GET  /public/restaurant/slots?date=&partySize=   start times with seats left
//   GET  /public/rooms/:id/availability?from=&to=   same as /rooms/:id/availability
// Every request waits for staff to confirm it in the dashboard. Nothing is paid online.
// Not built yet: POST /public/orders (food orders). The website shows "please call or
// WhatsApp us" when it gets a 404 there.
import { Router } from "express";
import { and, eq, gt, inArray, lte, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db/index.js";
import { eventEnquiries, menuItems, roomBookings, roomSetups, roomTypes, siteSettings, tableBlocks, tableBookings } from "../db/schema.js";
import { addDays, isIsoDate, nightsBetween, todayInWindhoek } from "../lib/dates.js";
import { isUniqueViolation, makeReference } from "../lib/references.js";
import { limitRequests } from "../lib/rate-limit.js";
import { DEFAULT_SETTINGS, SiteSettingsSchema, type SiteSettings } from "../lib/settings.js";
import { emailNewRequest, roomDetails, tableDetails } from "../lib/booking-emails.js";
import { HttpError } from "../middleware/errors.js";
import { getRoomAvailability, minAvailable, PENDING_HOLD_HOURS } from "../services/availability.js";
import { blocksAsSeated, seatsLeftFor, slotsForDay, startTimes, toMinutes, type SeatedBooking } from "../services/tables.js";

export const publicRequestsRouter = Router();

publicRequestsRouter.use((_req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});

// At most 10 form submissions per visitor every 10 minutes (bookings and enquiries together).
const formLimit = limitRequests(10, 10 * 60_000);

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

async function loadSettings(): Promise<SiteSettings> {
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
async function withFreshReference<T>(prefix: "R" | "T" | "E", save: (reference: string) => Promise<T>): Promise<T> {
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

// ---------- Table bookings ----------

/** What takes seats on a date: pending and confirmed bookings from any source, and seats staff blocked. */
async function seatedOn(dbOrTx: Pick<typeof db, "select">, day: string, allSeats: number): Promise<SeatedBooking[]> {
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

const OrderLine = z.object({
  menuItemId: z.number().int().positive(),
  quantity: z.number().int().min(1).max(50),
  side: z.string().trim().max(60).optional(),
});

const TableBookingBody = z.object({
  date: isoDate,
  timeSlot: time,
  partySize: z.number().int().min(1).max(500),
  guestName: name,
  email,
  phone,
  notes: notes(2000),
  preOrder: z.array(OrderLine).max(50).optional().default([]),
});

/** Turns a pre-order into a line for the booking notes, so the kitchen sees it until food orders are built. */
async function describePreOrder(lines: z.infer<typeof OrderLine>[]): Promise<string> {
  if (!lines.length) return "";
  const items = await db
    .select({ id: menuItems.id, name: menuItems.name, price: menuItems.price, isAvailable: menuItems.isAvailable, sideOptions: menuItems.sideOptions })
    .from(menuItems)
    .where(inArray(menuItems.id, [...new Set(lines.map((l) => l.menuItemId))]));
  const byId = new Map(items.map((i) => [i.id, i]));
  const parts: string[] = [];
  for (const line of lines) {
    const item = byId.get(line.menuItemId);
    if (!item) throw new HttpError(400, "invalid_input", "A dish in your pre-order is no longer on the menu. Please remove it.");
    if (!item.isAvailable) throw new HttpError(409, "unavailable", `Sorry, ${item.name} isn't available at the moment. Please remove it from your pre-order.`);
    if (item.sideOptions.length && (!line.side || !item.sideOptions.includes(line.side)))
      throw new HttpError(400, "invalid_input", `Please choose a side for ${item.name}.`);
    parts.push(`${line.quantity} × ${item.name}${line.side ? ` (${line.side})` : ""}`);
  }
  return `Pre-order (pay at the table): ${parts.join("; ")}`;
}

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

  let preOrderNote = "";
  if (body.preOrder.length) {
    const minutesAhead = nightsBetween(todayInWindhoek(), body.date) * 1440 + toMinutes(body.timeSlot) - minutesNowInWindhoek();
    if (minutesAhead < rules.preOrderNoticeMinutes) {
      throw new HttpError(
        409,
        "too_late",
        `Pre-orders need at least ${Math.round(rules.preOrderNoticeMinutes / 60)} hours' notice. Please book the table without the pre-order and order when you arrive.`,
      );
    }
    preOrderNote = await describePreOrder(body.preOrder);
  }

  const saved = await db.transaction(async (tx) => {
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
    return withFreshReference("T", async (reference) => {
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
          notes: [body.notes, preOrderNote].filter(Boolean).join("\n\n"),
          status: "pending",
          source: "website",
        })
        .returning();
      return row;
    });
  });

  void emailNewRequest({
    type: "table",
    reference: saved.reference,
    guestName: saved.guestName,
    email: saved.email,
    phone: saved.phone,
    notes: saved.notes,
    path: `/admin/bookings/tables/${saved.id}`,
    details: tableDetails(saved),
  });

  res.status(201).json({
    reference: saved.reference,
    status: "pending",
    date: saved.date,
    timeSlot: saved.timeSlot.slice(0, 5),
    partySize: saved.partySize,
    preOrder: null, // pre-orders are added to the booking's notes until food orders are built
  });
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
    path: "/admin",
    details: [
      ["Organisation", saved.organisation || "Not given"],
      ["Date", saved.eventDate ?? "Not decided"],
      ["People", saved.people ? String(saved.people) : "Not given"],
    ],
  });
  res.status(201).json({ reference: saved.reference, status: "new" });
});

// Staff list and mark enquiries in GET/PATCH /admin/event-enquiries (routes/admin-requests.ts).
