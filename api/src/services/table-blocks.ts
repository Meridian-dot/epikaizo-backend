// Restaurant seats staff have blocked, for the calendar and the /admin/table-blocks list.
import { and, asc, gt, lt } from "drizzle-orm";
import { db } from "../db/index.js";
import { tableBlocks } from "../db/schema.js";

export const toTableBlock = (b: typeof tableBlocks.$inferSelect) => ({
  id: b.id,
  startDate: b.startDate,
  endDate: b.endDate,
  startTime: b.startTime.slice(0, 5),
  endTime: b.endTime.slice(0, 5),
  seats: b.seats,
  reason: b.reason,
});

/** Blocks that touch [from, to). Leave either end out for no limit. */
export async function loadTableBlocks(from?: string, to?: string) {
  const rows = await db
    .select()
    .from(tableBlocks)
    .where(and(from ? gt(tableBlocks.endDate, from) : undefined, to ? lt(tableBlocks.startDate, to) : undefined))
    .orderBy(asc(tableBlocks.startDate), asc(tableBlocks.startTime));
  return rows.map(toTableBlock);
}
