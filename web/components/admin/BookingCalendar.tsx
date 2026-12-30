// web/components/admin/BookingCalendar.tsx
// A month calendar of room stays, table bookings and off-site/blocked rooms.
// Click a day to see everything booked for it. Also marks Namibian public holidays.
"use client";
import { useState } from "react";
import Link from "next/link";
import { addMonths, format, parseISO, startOfMonth } from "date-fns";
import type { BlockedDate, CalendarData, IsoDate, RoomBooking, TableBlock, TableBooking } from "@/types/api";
import { deleteBlockedDate, deleteTableBlock, getCalendar } from "@/lib/admin-api";
import { holidayOn } from "@/lib/holidays";
import { errorMessage, useLoad } from "@/lib/use-load";
import { niceDate, plusDays, shortDate, todayInWindhoek } from "@/lib/format";
import { tableBlockLabel } from "./AddDialog";
import { ConfirmDialog } from "./ConfirmDialog";
import { Card, ErrorBox, Loading, StatusBadge } from "./ui";

export type CalendarMode = "all" | "rooms" | "tables";
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const unanswered = (s: string) => s === "pending" || s === "expired";

// What is on one day. A stay covers the nights from check-in up to, not including, check-out.
export function dayDetails(data: CalendarData, day: IsoDate) {
  const live = data.rooms; // the API already leaves out declined and cancelled
  const staying = live.filter((b) => b.checkIn <= day && day < b.checkOut);
  const blocks = data.blocks.filter((b) => b.startDate <= day && day < b.endDate);
  const offsite = blocks.filter((b) => b.source === "offsite");
  const confirmedNights = staying.filter((b) => b.status === "confirmed").length + offsite.reduce((n, b) => n + b.units, 0);
  const tables = data.tables.filter((t) => t.date === day).sort((a, b) => a.timeSlot.localeCompare(b.timeSlot));
  const tableBlocks = data.tableBlocks.filter((b) => b.startDate <= day && day < b.endDate);
  return {
    tableBlocks,
    arrivals: live.filter((b) => b.checkIn === day),
    departures: live.filter((b) => b.checkOut === day),
    staying, blocks, offsite, confirmedNights, tables,
    covers: tables.filter((t) => t.status === "confirmed").reduce((n, t) => n + t.partySize, 0),
    waiting: staying.filter((b) => unanswered(b.status)).length + tables.filter((t) => t.status === "pending").length,
  };
}

export function BookingCalendar({ mode, selected, onPickDay, reloadKey, onChanged }: {
  mode: CalendarMode; selected: IsoDate; onPickDay: (day: IsoDate) => void; reloadKey: number; onChanged: () => void;
}) {
  const today = todayInWindhoek();
  const [month, setMonth] = useState(() => format(startOfMonth(parseISO(selected)), "yyyy-MM-dd"));

  // Load the whole visible grid (up to 6 weeks), so days from the next/previous month show too.
  const first = parseISO(month);
  const gridStart = plusDays(month, -((first.getDay() + 6) % 7));
  const gridEnd = plusDays(gridStart, 42);
  const cal = useLoad(() => getCalendar(gridStart, gridEnd), [gridStart, reloadKey]);
  const days = Array.from({ length: 42 }, (_, i) => plusDays(gridStart, i));
  const showRooms = mode !== "tables";
  const showTables = mode !== "rooms";

  function pick(day: IsoDate) {
    onPickDay(day);
    if (day.slice(0, 7) !== month.slice(0, 7)) setMonth(day.slice(0, 7) + "-01");
  }

  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_22rem]">
      <Card>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-bold">{format(first, "MMMM yyyy")}</h2>
          <div className="flex gap-1">
            <button className="min-h-10 rounded-lg border border-stone-300 px-3 hover:bg-stone-50" onClick={() => setMonth(format(addMonths(first, -1), "yyyy-MM-dd"))} aria-label="Previous month">‹</button>
            <button className="min-h-10 rounded-lg border border-stone-300 px-3 text-sm hover:bg-stone-50" onClick={() => pick(today)}>Today</button>
            <button className="min-h-10 rounded-lg border border-stone-300 px-3 hover:bg-stone-50" onClick={() => setMonth(format(addMonths(first, 1), "yyyy-MM-dd"))} aria-label="Next month">›</button>
          </div>
        </div>
        {cal.error && <ErrorBox message={cal.error} onRetry={cal.reload} />}
        <div className="grid grid-cols-7 gap-px overflow-hidden rounded-lg border border-stone-200 bg-stone-200 text-sm">
          {WEEKDAYS.map((d) => <div key={d} className="bg-stone-50 py-1 text-center text-xs font-medium text-stone-500">{d}</div>)}
          {days.map((day) => {
            const d = cal.data ? dayDetails(cal.data, day) : null;
            const holiday = holidayOn(day);
            const outOfUse = d ? d.blocks.filter((b) => b.source !== "offsite").reduce((n, b) => n + b.units, 0) : 0;
            const inMonth = day.slice(0, 7) === month.slice(0, 7);
            const full = cal.data && cal.data.totalRooms ? Math.min(1, (d?.confirmedNights ?? 0) / cal.data.totalRooms) : 0;
            return (
              <button key={day} onClick={() => pick(day)}
                className={`relative flex min-h-20 flex-col items-start gap-0.5 p-1.5 text-left transition sm:min-h-24 ${holiday ? "bg-rose-50" : inMonth ? "bg-white" : "bg-stone-50"} ${inMonth ? "" : "text-stone-400"} ${selected === day ? "ring-2 ring-inset ring-[#B9942C]" : "hover:bg-amber-50"}`}>
                <span className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold ${day === today ? "bg-[#3E160C] text-white" : ""}`}>
                  {Number(day.slice(8))}
                </span>
                {holiday && <span className="text-[11px] font-semibold leading-tight text-rose-800">{holiday}</span>}
                {d && showRooms && (d.confirmedNights > 0 || d.arrivals.length > 0) && (
                  <span className="text-[11px] leading-tight text-stone-700">
                    {d.confirmedNights > 0 && <span className="block">{d.confirmedNights} room{d.confirmedNights === 1 ? "" : "s"}</span>}
                    {d.arrivals.length > 0 && <span className="block text-green-800">{d.arrivals.length} arriving</span>}
                  </span>
                )}
                {d && showTables && d.tables.length > 0 && (
                  <span className="text-[11px] leading-tight text-stone-700">{d.tables.length} table{d.tables.length === 1 ? "" : "s"}</span>
                )}
                {d && ((showRooms && outOfUse > 0) || (showTables && d.tableBlocks.length > 0)) && (
                  <span className="text-[11px] leading-tight text-stone-500">{[showRooms && outOfUse > 0 && `${outOfUse} room${outOfUse === 1 ? "" : "s"} blocked`, showTables && d.tableBlocks.length > 0 && "tables blocked"].filter(Boolean).join(", ")}</span>
                )}
                {d && d.waiting > 0 && (mode === "all" || (mode === "rooms" ? d.staying.some((b) => unanswered(b.status)) : d.tables.some((t) => t.status === "pending"))) && (
                  <span className="absolute right-1.5 top-1.5 h-2.5 w-2.5 rounded-full bg-amber-500" title="Waiting for an answer" />
                )}
                {showRooms && full > 0 && (
                  <span className="absolute inset-x-1.5 bottom-1 h-1 rounded-full bg-stone-100">
                    <span className="block h-1 rounded-full bg-[#B9942C]" style={{ width: `${full * 100}%` }} />
                  </span>
                )}
              </button>
            );
          })}
        </div>
        <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-stone-500">
          <span><span className="mr-1 inline-block h-2.5 w-2.5 rounded-full bg-amber-500 align-middle" />Waiting for an answer</span>
          <span><span className="mr-1 inline-block h-2.5 w-2.5 rounded-sm bg-rose-200 align-middle" />Public holiday</span>
          {showRooms && <span><span className="mr-1 inline-block h-1 w-5 rounded-full bg-[#B9942C] align-middle" />How full the guest house is that night</span>}
        </p>
        {cal.loading && !cal.data && <Loading />}
      </Card>
      {cal.data && <DayPanel data={cal.data} day={selected} mode={mode} onChanged={onChanged} />}
    </div>
  );
}

function DayPanel({ data, day, mode, onChanged }: { data: CalendarData; day: IsoDate; mode: CalendarMode; onChanged: () => void }) {
  const holiday = holidayOn(day);
  const d = dayDetails(data, day);
  const showRooms = mode !== "tables";
  const showTables = mode !== "rooms";
  const nothing = (!showRooms || (d.staying.length + d.departures.length + d.blocks.length === 0)) && (!showTables || d.tables.length + d.tableBlocks.length === 0);
  return (
    <Card>
      <h3 className="text-lg font-bold text-[#3E160C]">{niceDate(day)}</h3>
      {holiday && <p className="font-medium text-rose-800">Public holiday: {holiday}</p>}
      {showRooms && <p className="text-sm text-stone-600">{d.confirmedNights} of {data.totalRooms} rooms booked that night</p>}
      {showTables && d.tables.length > 0 && <p className="text-sm text-stone-600">{d.tables.length} table booking{d.tables.length === 1 ? "" : "s"}, {d.covers} confirmed guests</p>}
      {nothing && <p className="mt-3 text-stone-600">Nothing booked on this day.</p>}
      <div className="mt-3 space-y-4">
        {showRooms && <RoomList title="Arriving" items={d.arrivals} />}
        {showRooms && <RoomList title="Staying the night" items={d.staying.filter((b) => b.checkIn !== day)} />}
        {showRooms && <RoomList title="Leaving" items={d.departures} />}
        {showRooms && <BlockList items={d.blocks} onChanged={onChanged} />}
        {showTables && <TableList items={d.tables} />}
        {showTables && <TableBlockList items={d.tableBlocks} onChanged={onChanged} />}
      </div>
    </Card>
  );
}

function RoomList({ title, items }: { title: string; items: RoomBooking[] }) {
  if (!items.length) return null;
  return (
    <section>
      <h4 className="mb-1 text-sm font-semibold uppercase tracking-wide text-stone-500">{title} ({items.length})</h4>
      <ul className="space-y-1">
        {items.map((b) => (
          <li key={b.id}>
            <Link href={`/admin/bookings/rooms/${b.id}`} className="flex items-start justify-between gap-2 rounded-lg p-2 hover:bg-stone-50">
              <span>
                <span className="block font-medium">{b.guestName}</span>
                <span className="block font-mono text-xs text-[#3E160C]">{b.reference}</span>
                <span className="block text-xs text-stone-600">{b.roomType.name} · {b.guests} guest{b.guests === 1 ? "" : "s"} · {b.nights} night{b.nights === 1 ? "" : "s"}</span>
              </span>
              <StatusBadge status={b.status} />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

// "Free again" with an are-you-sure box, used for blocked rooms and blocked seats.
function FreeButton({ text, remove, onChanged }: { text: string; remove: () => Promise<unknown>; onChanged: () => void }) {
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState("");
  return (
    <>
      <button className="mt-1 text-xs font-medium underline" onClick={() => setAsking(true)}>Remove</button>
      {error && <span className="block text-xs text-red-700">{error}</span>}
      {asking && (
        <ConfirmDialog title="Make this free again?" text={`${text}. Guests will be able to book it online.`} confirmLabel="Yes, make it free"
          onClose={() => setAsking(false)}
          onConfirm={async () => { try { await remove(); onChanged(); } catch (e) { setError(errorMessage(e)); } setAsking(false); }} />
      )}
    </>
  );
}

function BlockList({ items, onChanged }: { items: BlockedDate[]; onChanged: () => void }) {
  if (!items.length) return null;
  return (
    <section>
      <h4 className="mb-1 text-sm font-semibold uppercase tracking-wide text-stone-500">Booked off-site or blocked</h4>
      <ul className="space-y-1">
        {items.map((b) => (
          <li key={b.id} className="rounded-lg bg-stone-50 p-2 text-sm">
            <span className="font-medium">{b.units} × {b.roomTypeName}</span>
            <span className="ml-2 rounded-full bg-stone-200 px-2 text-xs">{b.source === "offsite" ? "Booked off-site" : "Out of use"}</span>
            {b.reason && <span className="block text-xs text-stone-600">{b.reason}</span>}
            <span className="block text-xs text-stone-600">{shortDate(b.startDate)}, free again {shortDate(b.endDate)}</span>
            <FreeButton text={`${b.units} × ${b.roomTypeName}, ${shortDate(b.startDate)} until ${shortDate(b.endDate)}`} remove={() => deleteBlockedDate(b.id)} onChanged={onChanged} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function TableBlockList({ items, onChanged }: { items: TableBlock[]; onChanged: () => void }) {
  if (!items.length) return null;
  return (
    <section>
      <h4 className="mb-1 text-sm font-semibold uppercase tracking-wide text-stone-500">Restaurant seats blocked</h4>
      <ul className="space-y-1">
        {items.map((b) => (
          <li key={b.id} className="rounded-lg bg-stone-50 p-2 text-sm">
            <span className="font-medium">{tableBlockLabel(b)}</span>
            {b.reason && <span className="block text-xs text-stone-600">{b.reason}</span>}
            <span className="block text-xs text-stone-600">{shortDate(b.startDate)}, free again {shortDate(b.endDate)}</span>
            <FreeButton text={`${tableBlockLabel(b)}, ${shortDate(b.startDate)} until ${shortDate(b.endDate)}`} remove={() => deleteTableBlock(b.id)} onChanged={onChanged} />
          </li>
        ))}
      </ul>
    </section>
  );
}

const SOURCE_LABEL: Record<string, string> = { phone: "By phone", walk_in: "Walk-in", offsite: "Off-site" };

function TableList({ items }: { items: TableBooking[] }) {
  if (!items.length) return null;
  return (
    <section>
      <h4 className="mb-1 text-sm font-semibold uppercase tracking-wide text-stone-500">Restaurant tables ({items.length})</h4>
      <ul className="space-y-1">
        {items.map((t) => (
          <li key={t.id}><Link href={`/admin/bookings/tables/${t.id}`} className="flex items-start justify-between gap-2 rounded-lg p-2 hover:bg-stone-50">
            <span>
              <span className="block font-medium">{t.timeSlot} · {t.guestName}</span>
              <span className="block font-mono text-xs text-[#3E160C]">{t.reference}</span>
              <span className="block text-xs text-stone-600">{t.partySize} people{t.source && t.source !== "website" ? ` · ${SOURCE_LABEL[t.source] ?? t.source}` : ""}</span>
            </span>
            <StatusBadge status={t.status} />
          </Link></li>
        ))}
      </ul>
    </section>
  );
}
