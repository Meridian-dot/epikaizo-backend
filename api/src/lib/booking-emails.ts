// The booking emails: who gets what, and the wording.
//   New request  -> staff ("new booking") and the guest ("we have your request")
//   Staff answer -> the guest (confirmed, declined or cancelled, with the staff's message)
import { eq } from "drizzle-orm";
import { db } from "../db/index.js";
import { siteSettings } from "../db/schema.js";
import { env } from "../env.js";
import { emailsOn, SENDER_NAME, sendEmail } from "./email.js";
import type { StoredOrderLine } from "../db/schema.js";
import { describeLines } from "../services/orders.js";
import { DEFAULT_SETTINGS, SiteSettingsSchema } from "./settings.js";

export type Details = [label: string, value: string][];
type RequestType = "room" | "table" | "event" | "order";

const NOUN: Record<RequestType, string> = { room: "room booking", table: "table booking", event: "event enquiry", order: "food order" };

/** Guests type these values, so they are never put into HTML as they are. */
export const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** Subject lines are plain text on one line. */
const oneLine = (s: string) => s.replace(/\s+/g, " ").trim();

const day = (iso: string) =>
  new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));
const money = (n: number) => `N$ ${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export const roomDetails = (b: {
  roomName: string; setupName: string; checkIn: string; checkOut: string; guests: number; childrenUnder12: number; totalPrice: number | null;
}): Details => [
  ["Room", `${b.roomName}, ${b.setupName}`],
  ["Arriving", day(b.checkIn)],
  ["Leaving", day(b.checkOut)],
  ["Guests", `${b.guests}${b.childrenUnder12 ? ` and ${b.childrenUnder12} children under 12` : ""}`],
  ...(b.totalPrice === null ? [] : [["Total, paid on arrival", money(b.totalPrice)] as [string, string]]),
];

export const tableDetails = (b: { date: string; timeSlot: string; partySize: number }): Details => [
  ["Date", day(b.date)],
  ["Time", b.timeSlot.slice(0, 5)],
  ["People", String(b.partySize)],
];

export const orderDetails = (o: { type: string; roomNumber: string | null; items: StoredOrderLine[]; deliveryFee: number; total: number; paymentMethod: string }): Details => [
  ["Order", describeLines(o.items)],
  ["For", o.type === "room_service" ? `Room ${o.roomNumber}` : o.type === "table" ? "Your table" : "Collection at the restaurant"],
  ...(o.deliveryFee ? [["Room delivery", money(o.deliveryFee)] as [string, string]] : []),
  ["Total", `${money(o.total)}, pay by ${o.paymentMethod} when you get it`],
];

export function layout(title: string, intro: string, rows: Details, after = ""): string {
  const table = rows
    .map(([k, v]) => `<tr><td style="padding:6px 16px 6px 0;color:#78716c">${escapeHtml(k)}</td><td style="padding:6px 0;font-weight:bold">${escapeHtml(v)}</td></tr>`)
    .join("");
  return `<div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;color:#1c1917">
<div style="background:#3E160C;color:#B9942C;padding:16px 20px;font-size:18px;font-weight:bold">${SENDER_NAME}</div>
<div style="padding:20px;border:1px solid #e7e5e4">
<h1 style="font-size:20px;color:#3E160C;margin:0 0 12px">${escapeHtml(title)}</h1>
<p>${escapeHtml(intro)}</p><table style="border-collapse:collapse">${table}</table>${after}</div></div>`;
}

async function contact() {
  const row = await db.query.siteSettings.findFirst({ where: eq(siteSettings.id, 1) });
  return (row ? SiteSettingsSchema.parse(row.data) : DEFAULT_SETTINGS).contact;
}
const isRealEmail = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) && !e.endsWith("@example.com");

/** Where "new booking" emails go: BOOKING_ALERT_EMAILS, or the email on the Settings page. */
export function staffRecipients(settingsEmail: string): string[] {
  const list = (env.BOOKING_ALERT_EMAILS ?? "").split(",").map((e) => e.trim()).filter(Boolean);
  return (list.length ? list : [settingsEmail]).filter(isRealEmail);
}

export type NewRequest = {
  type: RequestType; reference: string; guestName: string; email: string; phone: string; notes: string; path: string; details: Details;
};

export async function emailNewRequest(r: NewRequest): Promise<void> {
  if (!emailsOn()) return;
  try {
    const c = await contact();
    const link = env.DASHBOARD_URL ? `<p><a href="${escapeHtml(env.DASHBOARD_URL.replace(/\/$/, "") + r.path)}">Open it in the dashboard</a></p>` : "";
    const staffRows: Details = [["Reference", r.reference], ["Name", r.guestName], ["Phone", r.phone], ["Email", r.email || "Not given"], ...r.details, ...(r.notes ? [["Note", r.notes] as [string, string]] : [])];
    const jobs = staffRecipients(c.email).map((to) =>
      sendEmail({
        kind: "staff_alert", reference: r.reference, to, replyTo: isRealEmail(r.email) ? r.email : undefined,
        subject: oneLine(`New ${NOUN[r.type]}: ${r.guestName} (${r.reference})`),
        html: layout(`New ${NOUN[r.type]}`, "This came in through the website and is waiting for an answer.", staffRows, link),
      }),
    );
    // The guest's copy leaves out their note, so the form can't be used to mail text to strangers.
    if (isRealEmail(r.email))
      jobs.push(
        sendEmail({
          kind: "guest_received", reference: r.reference, to: r.email, replyTo: isRealEmail(c.email) ? c.email : undefined,
          subject: `We have your ${NOUN[r.type]} request (${r.reference})`,
          html: layout("Thank you, we have your request", `This is not confirmed yet. We will answer you by email or phone. Questions? Call us on ${c.phone}.`, [["Reference", r.reference], ...r.details]),
        }),
      );
    await Promise.all(jobs);
  } catch (e) {
    console.error(`Emails for ${r.reference} could not be prepared:`, e);
  }
}

const ANSWER = {
  confirmed: { title: "Your booking is confirmed", intro: "We look forward to welcoming you." },
  declined: { title: "Sorry, we can't take this booking", intro: "Please contact us if you would like to try other dates or times." },
  cancelled: { title: "Your booking has been cancelled", intro: "Please contact us if you have any questions." },
} as const;

export async function emailDecision(d: {
  type: "room" | "table"; reference: string; guestName: string; email: string; status: keyof typeof ANSWER; message?: string; details: Details;
}): Promise<void> {
  if (!emailsOn() || !isRealEmail(d.email)) return;
  try {
    const c = await contact();
    const a = ANSWER[d.status];
    const note = d.message ? `<p style="white-space:pre-wrap;background:#f5f5f4;padding:12px">${escapeHtml(d.message)}</p>` : "";
    await sendEmail({
      kind: "guest_decision", reference: d.reference, to: d.email, replyTo: isRealEmail(c.email) ? c.email : undefined,
      subject: `${a.title} (${d.reference})`,
      html: layout(a.title, `Dear ${oneLine(d.guestName)}. ${a.intro}`, [["Reference", d.reference], ...d.details], `${note}<p>Phone: ${escapeHtml(c.phone)}</p>`),
    });
  } catch (e) {
    console.error(`Email for ${d.reference} could not be prepared:`, e);
  }
}

const ORDER_ANSWER = {
  accepted: { title: "The kitchen has your order", intro: "We are preparing it now." },
  out_for_delivery: { title: "Your order is on its way", intro: "It is being brought to your room now." },
  ready: { title: "Your order is ready", intro: "You can collect it at the restaurant, or we will bring it to your table." },
  declined: { title: "Sorry, we can't take this order", intro: "Please call us if we can help with something else." },
  cancelled: { title: "Your order has been cancelled", intro: "Please call us if you have any questions." },
} as const;

export async function emailOrderUpdate(o: Parameters<typeof orderDetails>[0] & {
  reference: string; guestName: string; email: string; status: keyof typeof ORDER_ANSWER; message?: string;
}): Promise<void> {
  if (!emailsOn() || !isRealEmail(o.email)) return;
  try {
    const c = await contact();
    const a = ORDER_ANSWER[o.status];
    const note = o.message ? `<p style="white-space:pre-wrap;background:#f5f5f4;padding:12px">${escapeHtml(o.message)}</p>` : "";
    await sendEmail({
      kind: "guest_decision", reference: o.reference, to: o.email, replyTo: isRealEmail(c.email) ? c.email : undefined,
      subject: `${a.title} (${o.reference})`,
      html: layout(a.title, `Dear ${oneLine(o.guestName)}. ${a.intro}`, [["Reference", o.reference], ...orderDetails(o)], `${note}<p>Phone: ${escapeHtml(c.phone)}</p>`),
    });
  } catch (e) {
    console.error(`Email for ${o.reference} could not be prepared:`, e);
  }
}
