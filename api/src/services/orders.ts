// Food orders: checking the dishes, working out the price, and the steps an order goes through.
import { inArray } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db/index.js";
import { menuItems, type foodOrders, type StoredOrderLine } from "../db/schema.js";
import { HttpError } from "../middleware/errors.js";

export type OrderStatus = (typeof foodOrders.$inferSelect)["status"];
export type OrderType = (typeof foodOrders.$inferSelect)["type"];

export const OrderLineInput = z.object({
  menuItemId: z.number().int().positive(),
  quantity: z.number().int().min(1).max(50),
  side: z.string().trim().max(60).optional(),
  notes: z.string().trim().max(200).optional().default(""),
});

type Dish = { id: number; name: string; price: number; isAvailable: boolean; sideOptions: string[] };
const cents = (n: number) => Math.round(n * 100) / 100;

/** Prices always come from the menu, never from the browser. */
export function priceLines(lines: z.infer<typeof OrderLineInput>[], dishes: Dish[]): { items: StoredOrderLine[]; subtotal: number } {
  const byId = new Map(dishes.map((d) => [d.id, d]));
  const items = lines.map((line) => {
    const dish = byId.get(line.menuItemId);
    if (!dish) throw new HttpError(400, "invalid_input", "A dish in your order is no longer on the menu. Please remove it.");
    if (!dish.isAvailable) throw new HttpError(409, "unavailable", `Sorry, ${dish.name} isn't available at the moment. Please remove it from your order.`);
    if (dish.sideOptions.length && (!line.side || !dish.sideOptions.includes(line.side)))
      throw new HttpError(400, "invalid_input", `Please choose a side for ${dish.name}.`);
    return {
      menuItemId: dish.id,
      name: dish.name,
      quantity: line.quantity,
      side: dish.sideOptions.length ? line.side! : null,
      notes: line.notes,
      unitPrice: dish.price,
      lineTotal: cents(dish.price * line.quantity),
    };
  });
  return { items, subtotal: cents(items.reduce((n, l) => n + l.lineTotal, 0)) };
}

export async function loadAndPrice(lines: z.infer<typeof OrderLineInput>[]) {
  const dishes = await db
    .select({ id: menuItems.id, name: menuItems.name, price: menuItems.price, isAvailable: menuItems.isAvailable, sideOptions: menuItems.sideOptions })
    .from(menuItems)
    .where(inArray(menuItems.id, [...new Set(lines.map((l) => l.menuItemId))]));
  return priceLines(lines, dishes);
}

export const describeLines = (items: StoredOrderLine[]) =>
  items.map((l) => `${l.quantity} × ${l.name}${l.side ? ` (with ${l.side})` : ""}${l.notes ? ` [${l.notes}]` : ""}`).join("; ");

/** Same rules as nextOrderSteps() in web/lib/admin-api.ts. */
export function nextSteps(status: OrderStatus, type: OrderType): OrderStatus[] {
  switch (status) {
    case "received":
      return ["accepted", "declined"];
    case "accepted":
      return type === "room_service" ? ["out_for_delivery", "cancelled"] : ["ready", "cancelled"];
    case "out_for_delivery":
    case "ready":
      return ["completed"];
    default:
      return [];
  }
}
