// web/components/admin/PeriodDialog.tsx
// Opens when a bar on the dashboard's charts is clicked: every booking of that day, week or month.
"use client";
import { useState } from "react";
import Link from "next/link";
import type { IsoDate, RoomBooking, TableBooking } from "@/types/api";
import { getPeriodBookings } from "@/lib/admin-api";
import { useLoad } from "@/lib/use-load";
import { shortDate } from "@/lib/format";
import { Modal } from "./Modal";
import { ErrorBox, Loading, StatusBadge } from "./ui";

export type Period = { title: string; from: IsoDate; to: IsoDate }; // to is not included

export function PeriodDialog({ period, onClose }: { period: Period; onClose: () => void }) {
  const [view, setView] = useState<"made" | "takingPlace">("made");
  const data = useLoad(() => getPeriodBookings(period.from, period.to), [period.from, period.to]);
  const d = data.data;
  const offsite = view === "takingPlace" ? d?.takingPlace.offsite ?? [] : [];
  const tabs = d ? [
    { value: "made" as const, label: "Booked in this period", n: d.made.rooms.length + d.made.tables.length },
    { value: "takingPlace" as const, label: "Staying or dining in this period", n: d.takingPlace.rooms.length + d.takingPlace.tables.length + d.takingPlace.offsite.length },
  ] : [];
  const empty = d && d[view].rooms.length + d[view].tables.length + offsite.length === 0;
  return (
    <Modal title={period.title} onClose={onClose} wide>
      {data.error && <ErrorBox message={data.error} onRetry={data.reload} />}
      {!d && !data.error && <Loading />}
      {d && (
        <div className="space-y-5">
          <div className="grid gap-1 rounded-lg bg-stone-100 p-1 sm:grid-cols-2" role="group" aria-label="Which bookings">
            {tabs.map((t) => (
              <button key={t.value} onClick={() => setView(t.value)} aria-pressed={view === t.value}
                className={`rounded-md px-3 py-2 text-sm font-medium ${view === t.value ? "bg-white text-[#3E160C] shadow" : "text-stone-600"}`}>{t.label} ({t.n})</button>
            ))}
          </div>
          {empty && <p className="text-stone-600">No bookings.</p>}
          <Rooms items={d[view].rooms} />
          <Tables items={d[view].tables} />
          {offsite.length > 0 && (
            <section><Heading>Rooms booked off-site ({offsite.length})</Heading>
              <ul className="space-y-1 text-sm">{offsite.map((b) => <li key={b.id}>{b.units} × {b.roomTypeName} from {shortDate(b.startDate)}, free again {shortDate(b.endDate)}{b.reason ? ` · ${b.reason}` : ""}</li>)}</ul>
            </section>
          )}
        </div>
      )}
    </Modal>
  );
}

const Heading = ({ children }: { children: React.ReactNode }) => <h3 className="mb-1 font-semibold text-[#3E160C]">{children}</h3>;
const rowClass = "flex flex-wrap items-center justify-between gap-2 rounded-lg px-2 py-2 hover:bg-amber-50";

function Rooms({ items }: { items: RoomBooking[] }) {
  if (!items.length) return null;
  return (
    <section><Heading>Rooms ({items.length})</Heading>
      <ul className="divide-y divide-stone-100">
        {items.map((b) => (
          <li key={b.id}><Link className={rowClass} href={`/admin/bookings/rooms/${b.id}`}>
            <span><b className="font-mono text-sm">{b.reference}</b> · <b>{b.guestName}</b><span className="block text-sm text-stone-600">{b.roomType.name}, {b.setup.name} · {shortDate(b.checkIn)} to {shortDate(b.checkOut)}</span></span>
            <StatusBadge status={b.status} />
          </Link></li>
        ))}
      </ul>
    </section>
  );
}

function Tables({ items }: { items: TableBooking[] }) {
  if (!items.length) return null;
  return (
    <section><Heading>Restaurant tables ({items.length})</Heading>
      <ul className="divide-y divide-stone-100">
        {items.map((b) => (
          <li key={b.id}><Link className={rowClass} href={`/admin/bookings/tables/${b.id}`}>
            <span><b className="font-mono text-sm">{b.reference}</b> · <b>{b.guestName}</b><span className="block text-sm text-stone-600">{shortDate(b.date)} at {b.timeSlot} · {b.partySize} people</span></span>
            <StatusBadge status={b.status} />
          </Link></li>
        ))}
      </ul>
    </section>
  );
}
