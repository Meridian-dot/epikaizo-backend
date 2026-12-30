// web/app/admin/(panel)/bookings/tables/[id]/page.tsx  ->  /admin/bookings/tables/7
"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { decideTableBooking, getTableBooking } from "@/lib/admin-api";
import { useLoad } from "@/lib/use-load";
import { niceDate, windhoekTime } from "@/lib/format";
import { useAdmin } from "@/components/admin/AdminContext";
import { BookingActions } from "@/components/admin/BookingActions";
import { PrintBooking } from "@/components/admin/PrintBooking";
import { Card, ErrorBox, Loading, PageTitle, StatusBadge } from "@/components/admin/ui";

const SOURCE = { website: "The website", phone: "Phone", walk_in: "Walk-in", offsite: "Another website or app" } as const;

export default function TableBookingDetail() {
  const { id } = useParams<{ id: string }>();
  const { refreshSummary } = useAdmin();
  const booking = useLoad(() => getTableBooking(Number(id)), [id]);
  if (booking.loading && !booking.data) return <Loading />;
  if (booking.error && !booking.data)
    return <div className="space-y-3"><ErrorBox message={booking.error} /><Link href="/admin/calendar" className="underline">← Back to the calendar</Link></div>;
  const b = booking.data!;

  const guestRows: [string, string][] = [
    ["Name", b.guestName], ["Date", niceDate(b.date)], ["Time", b.timeSlot], ["People", String(b.partySize)],
  ];
  const staffRows: [string, string][] = [
    ["Phone", b.phone || "Not given"],
    ["Email", b.email || "Not given"],
    ["Booked through", SOURCE[b.source ?? "website"]],
    ["Received", windhoekTime(b.createdAt)],
    ...(b.decidedAt ? [["Answered", `${windhoekTime(b.decidedAt)} by ${b.decidedBy?.name ?? "someone"}`] as [string, string]] : []),
  ];

  return (
    <div>
      <div className="mx-auto max-w-3xl space-y-4 print:hidden">
        <Link href={`/admin/calendar?date=${b.date}`} className="text-sm underline">← Calendar</Link>
        <PageTitle action={<StatusBadge status={b.status} />}>{b.guestName}</PageTitle>
        <Card>
          <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2">
            {([["Reference", b.reference], ...guestRows.slice(1), ...staffRows] as [string, string][]).map(([k, v]) => (
              <div key={k} className="contents">
                <dt className="text-stone-500">{k}</dt>
                <dd className="break-words font-medium">{k === "Phone" && b.phone ? <a href={`tel:${v}`} className="underline">{v}</a> : k === "Email" && b.email ? <a href={`mailto:${v}`} className="underline">{v}</a> : v}</dd>
              </div>
            ))}
          </dl>
          {b.notes && <div className="mt-4"><p className="text-stone-500">Notes</p><p className="whitespace-pre-wrap break-words">{b.notes}</p></div>}
          {b.preOrderReference && (
            <p className="mt-3 rounded-lg bg-stone-50 p-3 text-sm">
              Has a food pre-order: <Link className="font-semibold underline" href={`/admin/orders?q=${b.preOrderReference}`}>{b.preOrderReference}</Link>.
              Declining or cancelling the table also cancels the pre-order.
            </p>
          )}
        </Card>
        {booking.error && <ErrorBox message={booking.error} />}
        <BookingActions status={b.status} guestName={b.guestName} email={b.email} phone={b.phone}
          decide={(action, message) => decideTableBooking(b.id, action, message)}
          onDone={() => { booking.reload(); refreshSummary(); }} />
      </div>
      <div className="mx-auto mt-4 max-w-3xl print:m-0 print:max-w-none">
        <PrintBooking title="Table booking" reference={b.reference} status={b.status} guestRows={guestRows} staffRows={staffRows} guestNote={b.notes} />
      </div>
    </div>
  );
}
