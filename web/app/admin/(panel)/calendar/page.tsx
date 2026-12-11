// web/app/admin/(panel)/calendar/page.tsx  ->  /admin/calendar
"use client";
import { useState } from "react";
import { BookingCalendar, type CalendarMode } from "@/components/admin/BookingCalendar";
import { PageTitle } from "@/components/admin/ui";

const MODES: { value: CalendarMode; label: string }[] = [
  { value: "all", label: "Rooms and tables" },
  { value: "rooms", label: "Rooms only" },
  { value: "tables", label: "Tables only" },
];

export default function CalendarPage() {
  const [mode, setMode] = useState<CalendarMode>("all");
  return (
    <div className="space-y-4">
      <PageTitle action={
        <div className="flex rounded-lg border border-stone-300 bg-white p-0.5" role="group" aria-label="Show">
          {MODES.map((m) => (
            <button key={m.value} onClick={() => setMode(m.value)} aria-pressed={mode === m.value}
              className={`rounded-md px-3 py-1.5 text-sm ${mode === m.value ? "bg-[#3E160C] text-white" : "hover:bg-stone-50"}`}>{m.label}</button>
          ))}
        </div>
      }>Calendar</PageTitle>
      <p className="text-stone-600">Click a day to see every room and restaurant booking for it.</p>
      <BookingCalendar mode={mode} />
    </div>
  );
}
