// web/components/admin/Reminders.tsx
// "Still waiting for an answer" lists and the off-site booking reminder.
// Used on the Dashboard and the Calendar.
"use client";
import Link from "next/link";
import type { RoomBooking, TableBooking } from "@/types/api";
import { niceDate, windhoekTime } from "@/lib/format";
import { StatusBadge } from "./ui";

export function UnconfirmedRooms({ items, total, compact }: { items: RoomBooking[]; total: number; compact?: boolean }) {
  return (
    <ReminderBox tone={total ? "amber" : "green"}
      title={total ? `${total} room request${total === 1 ? "" : "s"} waiting for an answer` : "Every room request has been answered"}
      action={total > items.length ? <Link className="text-sm font-medium underline" href="/admin/calendar">See all</Link> : null}>
      {total > 0 && (
        <ul className="divide-y divide-amber-200/70">
          {items.slice(0, compact ? 4 : 8).map((b) => (
            <li key={b.id}>
              <Link href={`/admin/bookings/rooms/${b.id}`} className="flex flex-wrap items-center justify-between gap-2 py-2 hover:underline">
                <span>
                  <span className="font-mono text-sm">{b.reference}</span> · <span className="font-medium">{b.guestName}</span>
                  <span className="text-sm text-stone-600"> · {b.roomType.name} · {niceDate(b.checkIn)}, {b.nights} night{b.nights === 1 ? "" : "s"}</span>
                </span>
                <span className="flex items-center gap-2 text-sm">
                  {b.status === "pending" && b.expiresAt && <span className="text-amber-900">Answer by {windhoekTime(b.expiresAt)}</span>}
                  <StatusBadge status={b.status} />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </ReminderBox>
  );
}

export function UnconfirmedTables({ items, total, compact }: { items: TableBooking[]; total: number; compact?: boolean }) {
  return (
    <ReminderBox tone={total ? "amber" : "green"}
      title={total ? `${total} table request${total === 1 ? "" : "s"} waiting for an answer` : "Every table request has been answered"}
      action={null}>
      {total > 0 && (
        <ul className="divide-y divide-amber-200/70">
          {items.slice(0, compact ? 4 : 8).map((t) => (
            <li key={t.id}>
              <Link href={`/admin/bookings/tables/${t.id}`} className="flex flex-wrap items-center justify-between gap-2 py-2 hover:underline">
                <span>
                  <span className="font-mono text-sm">{t.reference}</span> · <span className="font-medium">{t.guestName}</span>
                  <span className="text-sm text-stone-600"> · {niceDate(t.date)} at {t.timeSlot} · {t.partySize} people</span>
                </span>
                <StatusBadge status={t.status} />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </ReminderBox>
  );
}

// Nudge: bookings made by phone, walk-in or on other websites must be entered here,
// or the website will keep offering those rooms or seats.
export function OffsiteReminder() {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-sky-200 bg-sky-50 p-4 text-sky-950">
      <p><span className="font-semibold">Reminder: </span>Did anyone book by phone, walk-in, WhatsApp or on another website (like Booking.com)? Add it, so the website stops offering that room or table.</p>
      <Link href="/admin/calendar?add=room" className="rounded-lg bg-sky-900 px-4 py-2 text-sm font-medium text-white hover:bg-sky-800">Add a booking</Link>
    </div>
  );
}

function ReminderBox({ tone, title, action, children }: { tone: "amber" | "green"; title: string; action: React.ReactNode; children?: React.ReactNode }) {
  const colours = tone === "amber" ? "border-amber-300 bg-amber-50 text-amber-950" : "border-green-200 bg-green-50 text-green-900";
  return (
    <section className={`rounded-xl border p-4 ${colours}`}>
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-semibold">{tone === "amber" ? "⏳ " : "✓ "}{title}</h2>
        {action}
      </div>
      {children && <div className="mt-1">{children}</div>}
    </section>
  );
}
