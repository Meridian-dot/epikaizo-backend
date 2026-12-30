// More dashboard endpoints. Login required.
//   GET  /admin/notifications            newest website requests, and the last booking emails
//   GET  /admin/bookings/period?from&to  every booking made in, or taking place in, a period
//   GET, POST /admin/table-blocks; DELETE /admin/table-blocks/:id   restaurant seats out of use
//   GET  /admin/diagnostics              health of the database, photos and emails (manager only)
import { Router } from "express";
import { and, asc, count, desc, eq, gt, gte, inArray, lt, like, or, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db/index.js";
import { blockedDates, emailLog, eventEnquiries, foodOrders, photos, roomBookings, roomTypes, siteSettings, tableBlocks, tableBookings } from "../db/schema.js";
import { env } from "../env.js";
import { staffRecipients } from "../lib/booking-emails.js";
import { isIsoDate, nightsBetween } from "../lib/dates.js";
import { emailsOn } from "../lib/email.js";
import { DEFAULT_SETTINGS, SiteSettingsSchema } from "../lib/settings.js";
import { publicBase, useCloudinary } from "../lib/uploads.js";
import { requireManager, requireStaff } from "../middleware/auth.js";
import { loadTableBlocks, toTableBlock } from "../services/table-blocks.js";
import { loadBlocked, loadRoomBookings, loadTableBookings } from "./admin.js";

export const adminExtrasRouter = Router();

const isoDate = z.string().refine(isIsoDate, "Use a real date, YYYY-MM-DD");
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use HH:MM, e.g. 19:00");

// ---------- Notifications ----------
const NEWEST = 20;

adminExtrasRouter.get("/notifications", requireStaff, async (_req, res) => {
  const [rooms, tables, events, emails, orders] = await Promise.all([
    db
      .select({ id: roomBookings.id, reference: roomBookings.reference, name: roomBookings.guestName, day: roomBookings.checkIn, status: roomBookings.status, createdAt: roomBookings.createdAt, room: roomTypes.name })
      .from(roomBookings)
      .innerJoin(roomTypes, eq(roomBookings.roomTypeId, roomTypes.id))
      .orderBy(desc(roomBookings.createdAt))
      .limit(NEWEST),
    db
      .select({ id: tableBookings.id, reference: tableBookings.reference, name: tableBookings.guestName, day: tableBookings.date, time: tableBookings.timeSlot, people: tableBookings.partySize, status: tableBookings.status, createdAt: tableBookings.createdAt })
      .from(tableBookings)
      .where(eq(tableBookings.source, "website"))
      .orderBy(desc(tableBookings.createdAt))
      .limit(NEWEST),
    db.select().from(eventEnquiries).orderBy(desc(eventEnquiries.createdAt)).limit(NEWEST),
    db.select().from(emailLog).orderBy(desc(emailLog.createdAt), desc(emailLog.id)).limit(NEWEST),
    db.select().from(foodOrders).where(sql`${foodOrders.type} <> 'table'`).orderBy(desc(foodOrders.createdAt)).limit(NEWEST),
  ]);
  const items = [
    ...rooms.map((r) => ({ type: "room" as const, id: r.id, reference: r.reference, guestName: r.name, date: r.day as string | null, detail: r.room, status: r.status as string, createdAt: r.createdAt })),
    ...tables.map((t) => ({ type: "table" as const, id: t.id, reference: t.reference, guestName: t.name, date: t.day as string | null, detail: `${t.time.slice(0, 5)}, ${t.people} people`, status: t.status as string, createdAt: t.createdAt })),
    ...events.map((e) => ({ type: "event" as const, id: e.id, reference: e.reference, guestName: e.guestName, date: e.eventDate, detail: `${e.phone}${e.people ? `, ${e.people} people` : ""}`, status: e.status, createdAt: e.createdAt })),
    ...orders.map((o) => ({ type: "order" as const, id: o.id, reference: o.reference, guestName: o.guestName, date: null, detail: `${o.type === "room_service" ? `Room ${o.roomNumber}` : "Collection"}, N$ ${o.total.toFixed(2)}`, status: o.status as string, createdAt: o.createdAt })),
  ]
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
    .slice(0, NEWEST);
  res.json({
    emailsOn: emailsOn(),
    items,
    emails: emails.map((e) => ({ id: e.id, kind: e.kind, reference: e.reference, recipient: e.recipient, subject: e.subject, status: e.status, error: e.error, createdAt: e.createdAt })),
  });
});

// ---------- Every booking of a period (a bar on the dashboard's charts) ----------
const MAX_ROWS = 500;

adminExtrasRouter.get("/bookings/period", requireStaff, async (req, res) => {
  const { from, to } = z
    .object({ from: isoDate, to: isoDate }) // to is not included
    .refine((q) => q.from < q.to && nightsBetween(q.from, q.to) <= 366, { message: "Ask for 1 to 366 days.", path: ["to"] })
    .parse(req.query);
  const madeIn = (column: typeof roomBookings.createdAt | typeof tableBookings.createdAt) =>
    and(sql`(${column} at time zone 'Africa/Windhoek')::date >= ${from}`, sql`(${column} at time zone 'Africa/Windhoek')::date < ${to}`);
  const [roomsMade, tablesMade, roomsStaying, tables, offsite] = await Promise.all([
    loadRoomBookings(madeIn(roomBookings.createdAt), [desc(roomBookings.createdAt)], MAX_ROWS, 0),
    loadTableBookings(madeIn(tableBookings.createdAt), MAX_ROWS, 0),
    loadRoomBookings(and(eq(roomBookings.status, "confirmed"), lt(roomBookings.checkIn, to), gt(roomBookings.checkOut, from)), [asc(roomBookings.checkIn)], MAX_ROWS, 0),
    loadTableBookings(and(inArray(tableBookings.status, ["pending", "confirmed"]), gte(tableBookings.date, from), lt(tableBookings.date, to)), MAX_ROWS, 0),
    loadBlocked(and(eq(blockedDates.source, "offsite"), lt(blockedDates.startDate, to), gt(blockedDates.endDate, from))),
  ]);
  res.json({ from, to, made: { rooms: roomsMade, tables: tablesMade }, takingPlace: { rooms: roomsStaying, tables, offsite } });
});

// ---------- Blocked restaurant seats (endDate is not included, like blocked rooms) ----------
adminExtrasRouter.get("/table-blocks", requireStaff, async (req, res) => {
  const { from, to } = z.object({ from: isoDate.optional(), to: isoDate.optional() }).parse(req.query);
  res.json(await loadTableBlocks(from, to));
});

adminExtrasRouter.post("/table-blocks", requireStaff, async (req, res) => {
  const body = z
    .object({
      startDate: isoDate,
      endDate: isoDate,
      startTime: time,
      endTime: time,
      seats: z.number().int().min(1).max(1000).nullable(),
      reason: z.string().trim().max(500),
    })
    .refine((b) => b.endDate > b.startDate, { message: "The last day can't be before the first day.", path: ["endDate"] })
    .refine((b) => b.endTime > b.startTime, { message: "The end time must be after the start time.", path: ["endTime"] })
    .parse(req.body);
  const [row] = await db.insert(tableBlocks).values(body).returning();
  res.status(201).json(toTableBlock(row));
});

adminExtrasRouter.delete("/table-blocks/:id", requireStaff, async (req, res) => {
  const { id } = z.object({ id: z.coerce.number().int().positive() }).parse(req.params);
  await db.delete(tableBlocks).where(eq(tableBlocks.id, id));
  res.status(204).end();
});

// ---------- Developer page ----------
// Says whether each part is set up and working. Never returns keys, passwords or addresses of secrets.
adminExtrasRouter.get("/diagnostics", requireStaff, requireManager, async (_req, res) => {
  const started = performance.now();
  await db.execute(sql`select 1`);
  const databaseMs = Math.round(performance.now() - started);
  const [version, migrations, [photoCount], [badPhotos], emails, settingsRow] = await Promise.all([
    db.execute<{ v: string }>(sql`select current_setting('server_version') as v`),
    db.execute<{ n: number }>(sql`select count(*)::int as n from drizzle.__drizzle_migrations`).catch(() => null),
    db.select({ n: count() }).from(photos),
    db.select({ n: count() }).from(photos).where(or(like(photos.url, "http://localhost%"), like(photos.url, "http://127.0.0.1%"))),
    db.select({ status: emailLog.status, n: count() }).from(emailLog).where(gte(emailLog.createdAt, sql`now() - interval '30 days'`)).groupBy(emailLog.status),
    db.query.siteSettings.findFirst({ where: eq(siteSettings.id, 1) }),
  ]);
  const contactEmail = (settingsRow ? SiteSettingsSchema.parse(settingsRow.data) : DEFAULT_SETTINGS).contact.email;
  const emailCount = (status: string) => emails.find((e) => e.status === status)?.n ?? 0;
  const deployed = env.NODE_ENV === "production" || Boolean(env.RENDER_EXTERNAL_URL);
  res.json({
    api: { environment: env.NODE_ENV, node: process.version, uptimeSeconds: Math.round(process.uptime()), address: publicBase() },
    database: { ok: true, responseMs: databaseMs, version: version.rows[0]?.v ?? "", migrations: migrations?.rows[0]?.n ?? null },
    photos: {
      storage: useCloudinary ? "cloudinary" : "disk",
      // On a host like Render the disk is wiped on every restart, so photos saved there disappear.
      ok: useCloudinary || !deployed,
      total: photoCount.n,
      brokenLinks: deployed ? badPhotos.n : 0,
    },
    emails: { on: emailsOn(), staffRecipients: staffRecipients(contactEmail).length, dashboardLink: Boolean(env.DASHBOARD_URL), sent30Days: emailCount("sent"), failed30Days: emailCount("failed") },
  });
});
