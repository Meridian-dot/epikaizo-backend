// Staff view of meetings & events enquiries from the website. Login required.
//   GET   /admin/event-enquiries?status=new|handled&page=&pageSize=   newest first
//   PATCH /admin/event-enquiries/:id   { "status": "new" | "handled" }
import { Router } from "express";
import { count, desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db/index.js";
import { adminUsers, eventEnquiries } from "../db/schema.js";
import { requireStaff } from "../middleware/auth.js";
import { HttpError } from "../middleware/errors.js";

export const adminRequestsRouter = Router();

const STATUSES = ["new", "handled"] as const;

async function toEnquiries(rows: (typeof eventEnquiries.$inferSelect)[]) {
  const ids = [...new Set(rows.map((r) => r.handledBy).filter((x): x is number => x !== null))];
  const names = ids.length
    ? new Map((await db.select({ id: adminUsers.id, name: adminUsers.name }).from(adminUsers).where(inArray(adminUsers.id, ids))).map((u) => [u.id, u.name]))
    : new Map<number, string>();
  return rows.map((r) => ({
    id: r.id,
    reference: r.reference,
    guestName: r.guestName,
    organisation: r.organisation,
    email: r.email,
    phone: r.phone,
    date: r.eventDate,
    people: r.people,
    message: r.message,
    status: r.status,
    handledAt: r.handledAt,
    handledBy: r.handledBy ? { id: r.handledBy, name: names.get(r.handledBy) ?? "" } : null,
    createdAt: r.createdAt,
  }));
}

adminRequestsRouter.get("/event-enquiries", requireStaff, async (req, res) => {
  const q = z
    .object({
      status: z.enum(STATUSES).optional(),
      page: z.coerce.number().int().min(1).optional().default(1),
      pageSize: z.coerce.number().int().min(1).max(100).optional().default(20),
    })
    .parse(req.query);
  const where = q.status ? eq(eventEnquiries.status, q.status) : undefined;
  const [{ n }] = await db.select({ n: count() }).from(eventEnquiries).where(where);
  const rows = await db
    .select()
    .from(eventEnquiries)
    .where(where)
    .orderBy(desc(eventEnquiries.createdAt))
    .limit(q.pageSize)
    .offset((q.page - 1) * q.pageSize);
  res.json({ items: await toEnquiries(rows), total: n, page: q.page, pageSize: q.pageSize });
});

adminRequestsRouter.patch("/event-enquiries/:id", requireStaff, async (req, res) => {
  const { id } = z.object({ id: z.coerce.number().int().positive() }).parse(req.params);
  const { status } = z.object({ status: z.enum(STATUSES) }).parse(req.body);
  const [row] = await db
    .update(eventEnquiries)
    .set(status === "handled" ? { status, handledBy: req.user!.id, handledAt: new Date() } : { status, handledBy: null, handledAt: null })
    .where(eq(eventEnquiries.id, id))
    .returning();
  if (!row) throw new HttpError(404, "not_found", "That enquiry wasn't found. It may have been removed.");
  res.json((await toEnquiries([row]))[0]);
});
