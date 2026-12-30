// web/app/admin/(panel)/bookings/rooms/[id]/page.tsx  ->  /admin/bookings/rooms/12
"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { decideRoomBooking, getRoomBooking } from "@/lib/admin-api";
import { useLoad } from "@/lib/use-load";
import { money, niceDate, windhoekTime } from "@/lib/format";
import { useAdmin } from "@/components/admin/AdminContext";
import { BookingActions } from "@/components/admin/BookingActions";
import { PrintBooking } from "@/components/admin/PrintBooking";
import { Card, ErrorBox, Loading, PageTitle, StatusBadge } from "@/components/admin/ui";

export default function RoomBookingDetail() {
  const { id } = useParams<{ id: string }>();
  const { refreshSummary } = useAdmin();
  const booking = useLoad(() => getRoomBooking(Number(id)), [id]);

  if (booking.loading && !booking.data) return <Loading />;
  if (booking.error && !booking.data)
    return <div className="space-y-3"><ErrorBox message={booking.error} /><Link href="/admin/calendar" className="underline">← Back to the calendar</Link></div>;
  const b = booking.data!;

  const guestRows: [string, string][] = [
    ["Name", b.guestName],
    ["Room", b.roomType.name],
    ["Bed setup", b.setup.name],
    ["Arrives", niceDate(b.checkIn)],
    ["Leaves", niceDate(b.checkOut)],
    ["Nights", String(b.nights)],
    ["Guests", `${b.guests}${b.childrenUnder12 ? ` and ${b.childrenUnder12} under 12` : ""}`],
    // Totals always come from the API, never calculated here.
    ["Price", `${money(b.pricePerNight)} per night, ${money(b.totalPrice)} in total (paid on arrival)`],
  ];
  const staffRows: [string, string][] = [
    ["Phone", b.phone],
    ["Email", b.email],
    ["Requested", windhoekTime(b.createdAt)],
    ...(b.decidedAt ? [["Answered", `${windhoekTime(b.decidedAt)} by ${b.decidedBy?.name ?? "someone"}`] as [string, string]] : []),
  ];
  const rows: [string, string][] = [["Reference", b.reference], ...guestRows.slice(1), ...staffRows];

  return (
    <div>
    <div className="mx-auto max-w-3xl space-y-4 print:hidden">
      <Link href={`/admin/calendar?date=${b.checkIn}`} className="text-sm underline">← Calendar</Link>
      <PageTitle action={<StatusBadge status={b.status} />}>{b.guestName}</PageTitle>

      {b.status === "pending" && b.expiresAt && (
        <p className="rounded-lg bg-amber-50 p-3 text-amber-900">Holds the room until {windhoekTime(b.expiresAt)}</p>
      )}
      {b.status === "expired" && (
        <p className="rounded-lg bg-amber-50 p-3 text-amber-900">Nobody answered in time, so the room is no longer held. The guest still needs an answer: confirm it if a room is free, or decline it.</p>
      )}
      {b.status !== "declined" && b.status !== "cancelled" && (
        <p className="rounded-lg bg-stone-200 p-3 font-medium">Set up the room as: {b.setup.name}. Staff need 2 hours to change beds.</p>
      )}

      <Card>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2">
          {rows.map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="text-stone-500">{k}</dt>
              <dd className="font-medium">{k === "Phone" ? <a href={`tel:${v}`} className="underline">{v}</a> : k === "Email" ? <a href={`mailto:${v}`} className="underline">{v}</a> : v}</dd>
            </div>
          ))}
        </dl>
        {b.notes && (
          <div className="mt-4">
            <p className="text-stone-500">Guest&apos;s note</p>
            <p className="whitespace-pre-wrap break-words">{b.notes}</p>
          </div>
        )}
      </Card>

      {booking.error && <ErrorBox message={booking.error} />}
      <BookingActions
        status={b.status}
        guestName={b.guestName}
        email={b.email}
        phone={b.phone}
        decide={(action, message) => decideRoomBooking(b.id, action, message)}
        onDone={() => { booking.reload(); refreshSummary(); }}
      />
    </div>
      <div className="mx-auto mt-4 max-w-3xl print:m-0 print:max-w-none">
        <PrintBooking title="Room booking" reference={b.reference} status={b.status} guestRows={guestRows} staffRows={staffRows} guestNote={b.notes} />
      </div>
    </div>
  );
}
