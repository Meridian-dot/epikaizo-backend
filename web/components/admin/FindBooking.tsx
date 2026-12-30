// web/components/admin/FindBooking.tsx
// Search every room or table booking. Sits under the calendar.
"use client";
import { useState } from "react";
import Link from "next/link";
import type { BookingStatus } from "@/types/api";
import { getRoomBookings, getTableBookings } from "@/lib/admin-api";
import { useLoad } from "@/lib/use-load";
import { niceDate } from "@/lib/format";
import { Button, Card, ErrorBox, Field, inputClass, Loading, StatusBadge } from "./ui";

const STATUSES: { value: "" | BookingStatus; label: string }[] = [
  { value: "", label: "All" }, { value: "pending", label: "Pending" }, { value: "confirmed", label: "Confirmed" },
  { value: "expired", label: "Expired" }, { value: "declined", label: "Declined" }, { value: "cancelled", label: "Cancelled" },
];
const PAGE_SIZE = 12;

export function FindBooking({ reloadKey }: { reloadKey: number }) {
  const [kind, setKind] = useState<"rooms" | "tables">("rooms");
  const [status, setStatus] = useState<"" | BookingStatus>("");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const filters = [kind, status, q.trim(), page, reloadKey];
  const list = useLoad(async () => {
    const common = { q: q.trim() || undefined, page, pageSize: PAGE_SIZE };
    if (kind === "rooms") {
      const r = await getRoomBookings({ ...common, status: status ? [status] : undefined, sort: "createdAt" });
      return { total: r.total, rows: r.items.map((b) => ({ href: `/admin/bookings/rooms/${b.id}`, reference: b.reference, name: b.guestName, status: b.status, text: `${b.roomType.name}, ${b.setup.name}`, when: `${niceDate(b.checkIn)} to ${niceDate(b.checkOut)}` })) };
    }
    const t = await getTableBookings({ ...common, status: status || undefined });
    return { total: t.total, rows: t.items.map((b) => ({ href: `/admin/bookings/tables/${b.id}`, reference: b.reference, name: b.guestName, status: b.status, text: `${b.partySize} people`, when: `${niceDate(b.date)} at ${b.timeSlot}` })) };
  }, filters);
  const lastPage = Math.max(1, Math.ceil((list.data?.total ?? 0) / PAGE_SIZE));

  return (
    <section className="space-y-3">
      <h2 className="font-display text-2xl text-[#3E160C]">Find a booking</h2>
      <Card>
        <div className="grid gap-3 sm:grid-cols-[1fr_1fr_2fr]">
          <Field label="Bookings for">
            <select className={inputClass} value={kind} onChange={(e) => { setKind(e.target.value as "rooms" | "tables"); setPage(1); }}>
              <option value="rooms">Rooms</option><option value="tables">Restaurant tables</option>
            </select>
          </Field>
          <Field label="Status">
            <select className={inputClass} value={status} onChange={(e) => { setStatus(e.target.value as "" | BookingStatus); setPage(1); }}>
              {STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
            </select>
          </Field>
          <Field label="Search"><input className={inputClass} placeholder="Reference, name, phone or email" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} /></Field>
        </div>
      </Card>
      {list.error && <ErrorBox message={list.error} onRetry={list.reload} />}
      {list.loading && !list.data && <Loading />}
      {list.data?.rows.length === 0 && <p className="text-stone-600">No bookings match.</p>}
      <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {list.data?.rows.map((b) => (
          <li key={b.reference}>
            <Link href={b.href} className="flex h-full items-start justify-between gap-2 rounded-xl border border-stone-200 bg-white p-4 shadow-sm hover:border-amber-400">
              <span className="min-w-0">
                <span className="block font-mono text-sm font-semibold text-[#3E160C]">{b.reference}</span>
                <span className="block truncate font-medium">{b.name}</span>
                <span className="block text-sm text-stone-600">{b.when}</span>
                <span className="block text-sm text-stone-600">{b.text}</span>
              </span>
              <StatusBadge status={b.status} />
            </Link>
          </li>
        ))}
      </ul>
      {list.data && list.data.total > PAGE_SIZE && (
        <div className="flex items-center gap-3">
          <Button variant="secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</Button>
          <span>Page {page} of {lastPage}</span>
          <Button variant="secondary" disabled={page >= lastPage} onClick={() => setPage(page + 1)}>Next</Button>
        </div>
      )}
    </section>
  );
}
