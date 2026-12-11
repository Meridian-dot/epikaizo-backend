// web/components/admin/OffsiteForms.tsx
// Enter bookings that did not come through the website, so the website can't sell the same room or seats twice.
//  - Rooms: saved as an "off-site" blocked date (POST /admin/blocked-dates, source "offsite"),
//    which the website's availability check (GET /rooms/:id/availability) already subtracts.
//  - Tables: saved as a confirmed table booking (POST /admin/bookings/tables).
"use client";
import { useState, type FormEvent } from "react";
import type { AdminRoom, IsoDate } from "@/types/api";
import { createBlockedDate, createTableBooking, type StaffTableBookingInput } from "@/lib/admin-api";
import { errorMessage, fieldErrors } from "@/lib/use-load";
import { blockedLabel, plusDays } from "@/lib/format";
import { Button, Card, ErrorBox, Field, inputClass, SuccessBox } from "./ui";

const CHANNELS = ["Phone", "Walk-in", "WhatsApp", "Booking.com", "Airbnb", "Expedia", "Travel agent", "Other"];

export function OffsiteRoomForm({ rooms, firstNight, onSaved }: { rooms: AdminRoom[]; firstNight?: IsoDate; onSaved: () => void }) {
  const [form, setForm] = useState({ roomTypeId: "", firstNight: firstNight ?? "", lastNight: "", units: "1", channel: "Phone", guest: "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const [busy, setBusy] = useState(false);
  const [lastSeed, setLastSeed] = useState(firstNight);
  // When a day is clicked on the calendar, start the form on that day.
  if (firstNight !== lastSeed) { setLastSeed(firstNight); setForm({ ...form, firstNight: firstNight ?? "", lastNight: firstNight ?? "" }); }
  const room = rooms.find((r) => String(r.id) === form.roomTypeId);

  async function submit(ev: FormEvent) {
    ev.preventDefault();
    const e: Record<string, string> = {};
    if (!form.roomTypeId) e.roomTypeId = "Choose a room type.";
    if (!form.firstNight) e.startDate = "Choose the first night.";
    if (!form.lastNight) e.endDate = "Choose the last night.";
    if (form.firstNight && form.lastNight && form.lastNight < form.firstNight) e.endDate = "The last night can't be before the first night.";
    const units = Number(form.units);
    if (!Number.isInteger(units) || units < 1) e.units = "Enter a whole number, 1 or more.";
    else if (room && units > room.totalUnits) e.units = `${room.name} only has ${room.totalUnits} rooms.`;
    setErrors(e); setError(""); setDone("");
    if (Object.keys(e).length) return;
    setBusy(true);
    try {
      const reason = [form.channel, form.guest.trim()].filter(Boolean).join(" · ");
      const b = await createBlockedDate({
        roomTypeId: Number(form.roomTypeId), startDate: form.firstNight, endDate: plusDays(form.lastNight, 1),
        units, reason, source: "offsite",
      });
      setDone(`Marked as booked: ${b.units} × ${b.roomTypeName}, ${blockedLabel(b.startDate, b.endDate).replace("Blocked ", "")}. The website won't offer it.`);
      setForm({ ...form, guest: "", lastNight: "" });
      onSaved();
    } catch (err) { setErrors(fieldErrors(err)); setError(errorMessage(err)); } finally { setBusy(false); }
  }

  return (
    <Card>
      <form id="offsite" onSubmit={submit} className="space-y-4 scroll-mt-20">
        <div>
          <h2 className="text-lg font-bold">Mark a room booked off-site</h2>
          <p className="text-sm text-stone-600">For bookings by phone, walk-in or another website. The room becomes unavailable on the website for those nights.</p>
        </div>
        {error && <ErrorBox message={error} />}
        {done && <SuccessBox message={done} />}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Field label="Room type" error={errors.roomTypeId}>
            <select className={inputClass} value={form.roomTypeId} onChange={(e) => setForm({ ...form, roomTypeId: e.target.value })}>
              <option value="">Choose…</option>
              {rooms.map((r) => <option key={r.id} value={r.id}>{r.name} ({r.totalUnits} rooms)</option>)}
            </select>
          </Field>
          <Field label="First night" error={errors.startDate}>
            <input type="date" className={inputClass} value={form.firstNight} onChange={(e) => setForm({ ...form, firstNight: e.target.value })} />
          </Field>
          <Field label="Last night" error={errors.endDate} hint={form.lastNight ? `Guest leaves on ${plusDays(form.lastNight, 1)}` : undefined}>
            <input type="date" className={inputClass} value={form.lastNight} min={form.firstNight || undefined} onChange={(e) => setForm({ ...form, lastNight: e.target.value })} />
          </Field>
          <Field label="How many rooms" error={errors.units}>
            <input className={inputClass} inputMode="numeric" value={form.units} onChange={(e) => setForm({ ...form, units: e.target.value })} />
          </Field>
          <Field label="Booked through">
            <select className={inputClass} value={form.channel} onChange={(e) => setForm({ ...form, channel: e.target.value })}>
              {CHANNELS.map((c) => <option key={c}>{c}</option>)}
            </select>
          </Field>
          <Field label="Guest name (optional)" error={errors.reason}>
            <input className={inputClass} value={form.guest} onChange={(e) => setForm({ ...form, guest: e.target.value })} />
          </Field>
        </div>
        <Button type="submit" busy={busy}>Mark as booked</Button>
      </form>
    </Card>
  );
}

export function OffsiteTableForm({ date, onSaved }: { date?: IsoDate; onSaved: () => void }) {
  const [form, setForm] = useState({ date: date ?? "", timeSlot: "19:00", partySize: "2", guestName: "", phone: "", notes: "", source: "phone" as StaffTableBookingInput["source"] });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const [busy, setBusy] = useState(false);
  const [lastSeed, setLastSeed] = useState(date);
  if (date !== lastSeed) { setLastSeed(date); setForm({ ...form, date: date ?? "" }); }

  async function submit(ev: FormEvent) {
    ev.preventDefault();
    const e: Record<string, string> = {};
    if (!form.date) e.date = "Choose the date.";
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(form.timeSlot)) e.timeSlot = "Use HH:MM, e.g. 19:00";
    const partySize = Number(form.partySize);
    if (!Number.isInteger(partySize) || partySize < 1) e.partySize = "Enter a whole number, 1 or more.";
    if (!form.guestName.trim()) e.guestName = "Enter the guest's name.";
    setErrors(e); setError(""); setDone("");
    if (Object.keys(e).length) return;
    setBusy(true);
    try {
      const b = await createTableBooking({ date: form.date, timeSlot: form.timeSlot, partySize, guestName: form.guestName.trim(),
        phone: form.phone.trim(), notes: form.notes.trim(), source: form.source });
      setDone(`Added: ${b.guestName}, ${b.partySize} people at ${b.timeSlot}. Reference ${b.reference}.`);
      setForm({ ...form, guestName: "", phone: "", notes: "" });
      onSaved();
    } catch (err) { setErrors(fieldErrors(err)); setError(errorMessage(err)); } finally { setBusy(false); }
  }

  return (
    <Card>
      <form id="offsite" onSubmit={submit} className="space-y-4 scroll-mt-20">
        <div>
          <h2 className="text-lg font-bold">Add a phone or walk-in table booking</h2>
          <p className="text-sm text-stone-600">Saved as confirmed, so those seats are taken for online bookings too.</p>
        </div>
        {error && <ErrorBox message={error} />}
        {done && <SuccessBox message={done} />}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Field label="Date" error={errors.date}>
            <input type="date" className={inputClass} value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} />
          </Field>
          <Field label="Time" error={errors.timeSlot}>
            <input type="time" step={900} className={inputClass} value={form.timeSlot} onChange={(e) => setForm({ ...form, timeSlot: e.target.value })} />
          </Field>
          <Field label="People" error={errors.partySize}>
            <input className={inputClass} inputMode="numeric" value={form.partySize} onChange={(e) => setForm({ ...form, partySize: e.target.value })} />
          </Field>
          <Field label="Guest name" error={errors.guestName}>
            <input className={inputClass} value={form.guestName} onChange={(e) => setForm({ ...form, guestName: e.target.value })} />
          </Field>
          <Field label="Phone (optional)" error={errors.phone}>
            <input className={inputClass} inputMode="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          </Field>
          <Field label="Booked">
            <select className={inputClass} value={form.source} onChange={(e) => setForm({ ...form, source: e.target.value as StaffTableBookingInput["source"] })}>
              <option value="phone">By phone</option>
              <option value="walk_in">Walk-in</option>
              <option value="offsite">Another website or app</option>
            </select>
          </Field>
        </div>
        <Field label="Notes (optional)">
          <input className={inputClass} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
        </Field>
        <Button type="submit" busy={busy}>Add booking</Button>
      </form>
    </Card>
  );
}
