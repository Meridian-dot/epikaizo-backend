// Room requests nobody answered in time. The room is already free again (see holdsRoom in availability.ts);
// this marks the request "expired" so staff see it. They can still confirm it (if a room is free) or decline it.
import type { RequestHandler } from "express";
import { and, eq, lte } from "drizzle-orm";
import { db } from "../db/index.js";
import { roomBookings } from "../db/schema.js";

export async function markLapsedRequests(now = new Date()): Promise<void> {
  await db.update(roomBookings).set({ status: "expired" }).where(and(eq(roomBookings.status, "pending"), lte(roomBookings.expiresAt, now)));
}

const EVERY_MS = 30_000;
let last = 0;

/** Runs before the dashboard reads anything, at most twice a minute. A failure never blocks the dashboard. */
export const lapseOldRequests: RequestHandler = async (_req, _res, next) => {
  if (Date.now() - last >= EVERY_MS) {
    last = Date.now();
    await markLapsedRequests().catch((e) => console.error("Could not mark old requests as expired:", e));
  }
  next();
};
