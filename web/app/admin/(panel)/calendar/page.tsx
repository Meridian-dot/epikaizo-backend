// web/app/admin/(panel)/calendar/page.tsx  ->  /admin/calendar
// Everything about bookings in one place: the month, requests waiting for an answer,
// blocking dates, phone and walk-in bookings, and searching.
"use client";
import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { getRoomBookings, getTableBookings } from "@/lib/admin-api";
import { todayInWindhoek } from "@/lib/format";
import { useLoad } from "@/lib/use-load";
import { AddDialog, type AddKind } from "@/components/admin/AddDialog";
import { BookingCalendar, type CalendarMode } from "@/components/admin/BookingCalendar";
import { FindBooking } from "@/components/admin/FindBooking";
import { UnconfirmedRooms, UnconfirmedTables } from "@/components/admin/Reminders";
import { Button, PageTitle } from "@/components/admin/ui";

const MODES: { value: CalendarMode; label: string }[] = [
  { value: "all", label: "Rooms and tables" },
  { value: "rooms", label: "Rooms only" },
  { value: "tables", label: "Tables only" },
];

export default function CalendarPage() {
  const params = useSearchParams();
  const asked = params.get("date");
  const today = todayInWindhoek();
  const [day, setDay] = useState(asked && /^\d{4}-\d{2}-\d{2}$/.test(asked) ? asked : today);
  const [mode, setMode] = useState<CalendarMode>("all");
  const [adding, setAdding] = useState<AddKind | null>(params.get("add") === "room" ? "add-room" : null);
  const [version, setVersion] = useState(0); // goes up after every change, so each part reloads
  const rooms = useLoad(() => getRoomBookings({ status: ["pending", "expired"], sort: "checkIn", pageSize: 8 }), [version]);
  const tables = useLoad(() => getTableBookings({ status: "pending", pageSize: 100 }), [version]);
  const upcoming = tables.data?.items.filter((b) => b.date >= today) ?? [];

  return (
    <div className="space-y-6">
      <div>
        <PageTitle action={
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => setAdding("add-room")}>Add a booking</Button>
            <Button onClick={() => setAdding("block-rooms")}>Block dates</Button>
          </div>
        }>Calendar</PageTitle>
        <div className="-mt-2 flex flex-wrap items-center justify-between gap-3">
          <p className="text-stone-600">Click a day to see every booking for it.</p>
          <div className="flex rounded-lg border border-stone-300 bg-white p-0.5" role="group" aria-label="Show">
            {MODES.map((m) => (
              <button key={m.value} onClick={() => setMode(m.value)} aria-pressed={mode === m.value}
                className={`rounded-md px-3 py-1.5 text-sm ${mode === m.value ? "bg-[#3E160C] text-white" : "hover:bg-stone-50"}`}>{m.label}</button>
            ))}
          </div>
        </div>
      </div>
      <BookingCalendar mode={mode} selected={day} onPickDay={setDay} reloadKey={version} onChanged={() => setVersion((v) => v + 1)} />
      <section className="grid gap-3 lg:grid-cols-2" aria-label="Waiting for an answer">
        {rooms.data && <UnconfirmedRooms items={rooms.data.items} total={rooms.data.total} />}
        {tables.data && <UnconfirmedTables items={upcoming} total={upcoming.length} />}
      </section>
      <FindBooking reloadKey={version} />
      {adding && <AddDialog start={adding} day={day < today ? today : day} onClose={() => setAdding(null)} onSaved={() => setVersion((v) => v + 1)} />}
    </div>
  );
}
