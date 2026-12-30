// Food orders for the kitchen and reception. Login required.
//   GET   /admin/orders?status=a,b&type=&q=&page=&pageSize=   newest first
//   PATCH /admin/orders/:id   { status, message? }            the next step only (see nextSteps)
import { Router } from "express";
import { and, count, desc, eq, ilike, inArray, or, type SQL } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db/index.js";
import { adminUsers, foodOrders, siteSettings, tableBookings } from "../db/schema.js";
import { emailOrderUpdate } from "../lib/booking-emails.js";
import { DEFAULT_SETTINGS, SiteSettingsSchema } from "../lib/settings.js";
import { requireStaff } from "../middleware/auth.js";
import { HttpError } from "../middleware/errors.js";
import { nextSteps } from "../services/orders.js";

export const adminOrdersRouter = Router();

const STATUSES = ["received", "accepted", "out_for_delivery", "ready", "completed", "declined", "cancelled"] as const;
export const OPEN_ORDERS = ["received", "accepted", "out_for_delivery", "ready"] as const;

export async function loadOrders(where: SQL | undefined, limit: number, offset = 0) {
  const rows = await db
    .select({ o: foodOrders, tableReference: tableBookings.reference, decidedName: adminUsers.name })
    .from(foodOrders)
    .leftJoin(tableBookings, eq(foodOrders.tableBookingId, tableBookings.id))
    .leftJoin(adminUsers, eq(foodOrders.decidedBy, adminUsers.id))
    .where(where)
    .orderBy(desc(foodOrders.createdAt), desc(foodOrders.id))
    .limit(limit)
    .offset(offset);
  return rows.map(({ o, tableReference, decidedName }) => ({
    id: o.id,
    reference: o.reference,
    type: o.type,
    status: o.status,
    roomNumber: o.roomNumber,
    items: o.items,
    subtotal: o.subtotal,
    deliveryFee: o.deliveryFee,
    total: o.total,
    paymentMethod: o.paymentMethod,
    guestName: o.guestName,
    phone: o.phone,
    email: o.email || null,
    notes: o.notes,
    tableBookingReference: tableReference,
    estimatedReadyAt: o.estimatedReadyAt,
    createdAt: o.createdAt,
    updatedAt: o.updatedAt,
    decidedBy: o.decidedBy ? { id: o.decidedBy, name: decidedName ?? "" } : null,
  }));
}

adminOrdersRouter.get("/orders", requireStaff, async (req, res) => {
  const f = z
    .object({
      status: z
        .union([z.string(), z.array(z.string())])
        .optional()
        .transform((v) => (v === undefined ? [] : [v].flat().flatMap((s) => s.split(",")).filter(Boolean)))
        .pipe(z.array(z.enum(STATUSES))),
      type: z.enum(["room_service", "collection", "table"]).optional(),
      q: z.string().trim().max(100).optional(),
      page: z.coerce.number().int().min(1).optional().default(1),
      pageSize: z.coerce.number().int().min(1).max(100).optional().default(50),
    })
    .parse(req.query);
  const like = f.q ? `%${f.q}%` : undefined;
  const where = and(
    f.status.length ? inArray(foodOrders.status, f.status) : undefined,
    f.type ? eq(foodOrders.type, f.type) : undefined,
    like
      ? or(ilike(foodOrders.reference, like), ilike(foodOrders.guestName, like), ilike(foodOrders.phone, like), eq(foodOrders.roomNumber, f.q!))
      : undefined,
  );
  const [{ n }] = await db.select({ n: count() }).from(foodOrders).where(where);
  res.json({ items: await loadOrders(where, f.pageSize, (f.page - 1) * f.pageSize), total: n, page: f.page, pageSize: f.pageSize });
});

adminOrdersRouter.patch("/orders/:id", requireStaff, async (req, res) => {
  const { id } = z.object({ id: z.coerce.number().int().positive() }).parse(req.params);
  const { status, message } = z.object({ status: z.enum(STATUSES), message: z.string().trim().max(1000).optional() }).parse(req.body);
  const current = await db.query.foodOrders.findFirst({ where: eq(foodOrders.id, id) });
  if (!current) throw new HttpError(404, "not_found", "That order no longer exists.");
  const conflict = () => new HttpError(409, "invalid_state", "Someone else has already moved this order on. It has been reloaded.");
  if (!nextSteps(current.status, current.type).includes(status)) throw conflict();
  if (status === "accepted" && current.tableBookingId) {
    const table = await db.query.tableBookings.findFirst({ where: eq(tableBookings.id, current.tableBookingId) });
    if (table?.status !== "confirmed")
      throw new HttpError(409, "invalid_state", `This food goes with table ${table?.reference ?? ""}, which isn't confirmed yet. Confirm the table first.`);
  }
  let ready = current.estimatedReadyAt;
  if (status === "accepted" && current.type !== "table") {
    const row = await db.query.siteSettings.findFirst({ where: eq(siteSettings.id, 1) });
    const settings = row ? SiteSettingsSchema.parse(row.data) : DEFAULT_SETTINGS;
    ready = new Date(Date.now() + settings.ordering.prepMinutes * 60_000);
  }
  // Only move it if nobody else did in the meantime.
  const moved = await db
    .update(foodOrders)
    .set({ status, estimatedReadyAt: ready, decidedBy: req.user!.id })
    .where(and(eq(foodOrders.id, id), eq(foodOrders.status, current.status)))
    .returning({ id: foodOrders.id });
  if (!moved.length) throw conflict();
  const [order] = await loadOrders(eq(foodOrders.id, id), 1);
  if (status !== "received" && status !== "completed")
    void emailOrderUpdate({ ...order, email: order.email ?? "", status, message });
  res.json(order);
});
