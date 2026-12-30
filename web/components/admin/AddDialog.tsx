// web/components/admin/AddDialog.tsx
// The calendar's pop-up: block rooms, block restaurant seats, or enter a booking that
// did not come through the website.
"use client";
import { useState, type FormEvent } from "react";
import type { IsoDate } from "@/types/api";
import { createBlockedDate, createTableBlock, getRooms } from "@/lib/admin-api";
import { errorMessage, fieldErrors, useLoad } from "@/lib/use-load";
import { blockedLabel, plusDays } from "@/lib/format";
import { Modal } from "./Modal";
import { OffsiteRoomForm, OffsiteTableForm } from "./OffsiteForms";
import { Button, ErrorBox, Field, inputClass, Loading, SuccessBox, Toggle } from "./ui";

export type AddKind = "block-rooms" | "block-tables" | "add-room" | "add-table";
const KINDS: { value: AddKind; label: string; group: "block" | "add" }[] = [
  { value: "block-rooms", label: "Rooms", group: "block" },
  { value: "block-tables", label: "Restaurant tables", group: "block" },
  { value: "add-room", label: "Room", group: "add" },
  { value: "add-table", label: "Restaurant table", group: "add" },
];

export function AddDialog({ start, day, onClose, onSaved }: { start: AddKind; day: IsoDate; onClose: () => void; onSaved: () => void }) {
  const [kind, setKind] = useState(start);
  const rooms = useLoad(getRooms);
  const group = KINDS.find((k) => k.value === start)!.group;
  return (
    <Modal title={group === "block" ? "Block dates" : "Add a booking"} onClose={onClose}>
      <div className="mb-4 grid grid-cols-2 gap-1 rounded-lg bg-stone-100 p-1" role="group" aria-label="What is it for?">
        {KINDS.filter((k) => k.group === group).map((k) => (
          <button key={k.value} onClick={() => setKind(k.value)} aria-pressed={kind === k.value}
            className={`rounded-md px-3 py-2 font-medium ${kind === k.value ? "bg-white text-[#3E160C] shadow" : "text-stone-600"}`}>{k.label}</button>
        ))}
      </div>
      {rooms.error && <ErrorBox message={rooms.error} onRetry={rooms.reload} />}
      {(kind === "block-rooms" || kind === "add-room") && !rooms.data && !rooms.error && <Loading />}
      {kind === "block-rooms" && rooms.data && <BlockRoomsForm rooms={rooms.data} day={day} onSaved={onSaved} />}
      {kind === "block-tables" && <BlockTablesForm day={day} onSaved={onSaved} />}
      {kind === "add-room" && rooms.data && <OffsiteRoomForm rooms={rooms.data} firstNight={day} onSaved={onSaved} />}
      {kind === "add-table" && <OffsiteTableForm date={day} onSaved={onSaved} />}
    </Modal>
  );
}

function BlockRoomsForm({ rooms, day, onSaved }: { rooms: { id: number; name: string; totalUnits: number }[]; day: IsoDate; onSaved: () => void }) {
  const [form, setForm] = useState({ roomTypeId: "", firstNight: day, lastNight: day, units: "1", reason: "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const [busy, setBusy] = useState(false);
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
      // endDate is EXCLUSIVE: the first night that is free again = last blocked night + 1 day.
      const b = await createBlockedDate({ roomTypeId: Number(form.roomTypeId), startDate: form.firstNight, endDate: plusDays(form.lastNight, 1), units, reason: form.reason.trim() });
      setDone(`${blockedLabel(b.startDate, b.endDate)} for ${b.units} × ${b.roomTypeName}.`);
      setForm({ ...form, reason: "" });
      onSaved();
    } catch (err) { setErrors(fieldErrors(err)); setError(errorMessage(err)); } finally { setBusy(false); }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <p className="text-stone-600">Take rooms out of use, for example for painting. Guests can&apos;t book them on those nights.</p>
      {error && <ErrorBox message={error} />}
      {done && <SuccessBox message={done} />}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Room type" error={errors.roomTypeId}>
          <select className={inputClass} value={form.roomTypeId} onChange={(e) => setForm({ ...form, roomTypeId: e.target.value })}>
            <option value="">Choose…</option>
            {rooms.map((r) => <option key={r.id} value={r.id}>{r.name} ({r.totalUnits} rooms)</option>)}
          </select>
        </Field>
        <Field label="How many rooms" error={errors.units}><input className={inputClass} inputMode="numeric" value={form.units} onChange={(e) => setForm({ ...form, units: e.target.value })} /></Field>
        <Field label="First night blocked" error={errors.startDate}><input type="date" className={inputClass} value={form.firstNight} onChange={(e) => setForm({ ...form, firstNight: e.target.value })} /></Field>
        <Field label="Last night blocked" error={errors.endDate} hint={form.lastNight ? `Free again on the night of ${plusDays(form.lastNight, 1)}` : undefined}>
          <input type="date" className={inputClass} value={form.lastNight} min={form.firstNight || undefined} onChange={(e) => setForm({ ...form, lastNight: e.target.value })} />
        </Field>
      </div>
      <Field label="Reason (staff only)" error={errors.reason}><input className={inputClass} placeholder="For example: Painting" value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} /></Field>
      <Button type="submit" busy={busy}>Block these nights</Button>
    </form>
  );
}

function BlockTablesForm({ day, onSaved }: { day: IsoDate; onSaved: () => void }) {
  const [form, setForm] = useState({ firstDay: day, lastDay: day, allDay: true, from: "18:00", to: "22:00", everySeat: true, seats: "", reason: "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(ev: FormEvent) {
    ev.preventDefault();
    const e: Record<string, string> = {};
    if (!form.firstDay) e.startDate = "Choose the first day.";
    if (!form.lastDay) e.endDate = "Choose the last day.";
    else if (form.lastDay < form.firstDay) e.endDate = "The last day can't be before the first day.";
    if (!form.allDay && !(form.from && form.to && form.to > form.from)) e.endTime = "The end time must be after the start time.";
    const seats = Number(form.seats);
    if (!form.everySeat && (!Number.isInteger(seats) || seats < 1)) e.seats = "Enter a whole number, 1 or more.";
    setErrors(e); setError(""); setDone("");
    if (Object.keys(e).length) return;
    setBusy(true);
    try {
      const b = await createTableBlock({
        startDate: form.firstDay, endDate: plusDays(form.lastDay, 1),
        startTime: form.allDay ? "00:00" : form.from, endTime: form.allDay ? "23:59" : form.to,
        seats: form.everySeat ? null : seats, reason: form.reason.trim(),
      });
      setDone(`${blockedLabel(b.startDate, b.endDate)}: ${tableBlockLabel(b)}.`);
      setForm({ ...form, reason: "" });
      onSaved();
    } catch (err) { setErrors(fieldErrors(err)); setError(errorMessage(err)); } finally { setBusy(false); }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <p className="text-stone-600">Keep restaurant seats free, for example for a private function. Guests can&apos;t book those seats online. Bookings you already have stay as they are.</p>
      {error && <ErrorBox message={error} />}
      {done && <SuccessBox message={done} />}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="First day" error={errors.startDate}><input type="date" className={inputClass} value={form.firstDay} onChange={(e) => setForm({ ...form, firstDay: e.target.value })} /></Field>
        <Field label="Last day" error={errors.endDate}><input type="date" className={inputClass} value={form.lastDay} min={form.firstDay || undefined} onChange={(e) => setForm({ ...form, lastDay: e.target.value })} /></Field>
      </div>
      <Toggle checked={form.allDay} onChange={(allDay) => setForm({ ...form, allDay })} label="All day" />
      {!form.allDay && (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="From" error={errors.startTime}><input type="time" className={inputClass} value={form.from} onChange={(e) => setForm({ ...form, from: e.target.value })} /></Field>
          <Field label="Until" error={errors.endTime}><input type="time" className={inputClass} value={form.to} onChange={(e) => setForm({ ...form, to: e.target.value })} /></Field>
        </div>
      )}
      <div><Toggle checked={form.everySeat} onChange={(everySeat) => setForm({ ...form, everySeat })} label="The whole restaurant" /></div>
      {!form.everySeat && <Field label="How many seats" error={errors.seats}><input className={inputClass} inputMode="numeric" value={form.seats} onChange={(e) => setForm({ ...form, seats: e.target.value })} /></Field>}
      <Field label="Reason (staff only)" error={errors.reason}><input className={inputClass} placeholder="For example: Wedding" value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} /></Field>
      <Button type="submit" busy={busy}>Block these seats</Button>
    </form>
  );
}

export function tableBlockLabel(b: { seats: number | null; startTime: string; endTime: string }): string {
  const what = b.seats === null ? "Whole restaurant" : `${b.seats} seat${b.seats === 1 ? "" : "s"}`;
  return `${what}, ${b.startTime === "00:00" && b.endTime === "23:59" ? "all day" : `${b.startTime} to ${b.endTime}`}`;
}
