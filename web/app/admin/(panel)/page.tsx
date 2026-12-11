// web/app/admin/(panel)/page.tsx  ->  /admin  (the Dashboard)
// Today at a glance, bookings still waiting for an answer, and numbers over time.
"use client";
import { useState } from "react";
import Link from "next/link";
import { format, parseISO } from "date-fns";
import type { Stats, StatsDay, StatsDays } from "@/types/api";
import { getBrief, getStats } from "@/lib/admin-api";
import { useLoad } from "@/lib/use-load";
import { niceDate } from "@/lib/format";
import { useAdmin } from "@/components/admin/AdminContext";
import { BarChart, type Bar } from "@/components/admin/BarChart";
import { OffsiteReminder, UnconfirmedRooms, UnconfirmedTables } from "@/components/admin/Reminders";
import { Card, ErrorBox, Loading, PageTitle, StatusBadge } from "@/components/admin/ui";

const PERIODS: { days: StatsDays; label: string }[] = [
  { days: 7, label: "7 days" }, { days: 30, label: "30 days" }, { days: 90, label: "3 months" }, { days: 365, label: "12 months" },
];

export default function DashboardPage() {
  const { user, summary } = useAdmin();
  const brief = useLoad(getBrief);
  const [days, setDays] = useState<StatsDays>(30);
  const stats = useLoad(() => getStats(days), [days]);
  const b = brief.data;

  return (
    <div className="space-y-6">
      <PageTitle>Dashboard</PageTitle>
      <p className="-mt-4 text-stone-600">Hello {user.name.split(" ")[0]}. Here is {b ? niceDate(b.date) : "today"} at a glance.</p>

      {brief.loading && !b && <Loading />}
      {brief.error && <ErrorBox message={brief.error} onRetry={brief.reload} />}

      {b && (
        <>
          {/* Today at a glance */}
          <section aria-label="Today" className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
            <Tile label="Rooms booked tonight" value={`${b.roomsOccupiedTonight} / ${b.totalRooms}`}
              note={b.roomsBlockedTonight ? `${b.roomsBlockedTonight} out of use` : `${Math.max(0, b.totalRooms - b.roomsOccupiedTonight)} free`} href="/admin/calendar" />
            <Tile label="Guests staying" value={b.guestsInHouse} note="booked online, confirmed" href="/admin/calendar" />
            <Tile label="Arriving today" value={b.arrivals.length} note={`${b.arrivalsTomorrow} tomorrow`} href="/admin/bookings/rooms" />
            <Tile label="Leaving today" value={b.departures.length} href="/admin/bookings/rooms" />
            <Tile label="Tables today" value={b.tablesToday.length} note={`${b.coversToday} guests confirmed`} href="/admin/bookings/tables" />
            <Tile label="Meals due" value={b.mealsDue.length}
              note={summary ? `${summary.newOrders} new orders` : "food orders"} href="/admin/orders" />
          </section>

          {/* Reminders */}
          <section className="grid gap-3 lg:grid-cols-2">
            <UnconfirmedRooms items={b.unconfirmed.rooms} total={b.unconfirmed.roomCount} compact />
            <UnconfirmedTables items={b.unconfirmed.tables} total={b.unconfirmed.tableCount} compact />
          </section>
          <OffsiteReminder kind="rooms" href="/admin/bookings/rooms#offsite" />

          {/* Who and what today */}
          <section className="grid gap-3 lg:grid-cols-3">
            <Card>
              <h2 className="mb-2 font-bold">Arriving today</h2>
              {b.arrivals.length === 0 ? <p className="text-sm text-stone-600">No arrivals.</p> : (
                <ul className="space-y-1 text-sm">
                  {b.arrivals.map((x) => (
                    <li key={x.id}><Link className="hover:underline" href={`/admin/bookings/rooms/${x.id}`}><b>{x.guestName}</b> · {x.roomType.name} · {x.guests} guest{x.guests === 1 ? "" : "s"}, {x.nights} night{x.nights === 1 ? "" : "s"}</Link></li>
                  ))}
                </ul>
              )}
              {b.departures.length > 0 && (
                <>
                  <h3 className="mb-1 mt-3 text-sm font-semibold">Leaving today</h3>
                  <ul className="space-y-1 text-sm">{b.departures.map((x) => <li key={x.id}>{x.guestName} · {x.roomType.name}</li>)}</ul>
                </>
              )}
              {b.offsiteTonight.length > 0 && (
                <>
                  <h3 className="mb-1 mt-3 text-sm font-semibold">Booked off-site tonight</h3>
                  <ul className="space-y-1 text-sm">{b.offsiteTonight.map((x) => <li key={x.id}>{x.units} × {x.roomTypeName}{x.reason ? ` · ${x.reason}` : ""}</li>)}</ul>
                </>
              )}
            </Card>
            <Card>
              <h2 className="mb-2 font-bold">Restaurant today</h2>
              {b.tablesToday.length === 0 ? <p className="text-sm text-stone-600">No table bookings.</p> : (
                <ul className="space-y-1 text-sm">
                  {b.tablesToday.map((t) => (
                    <li key={t.id} className="flex items-center justify-between gap-2">
                      <span><b>{t.timeSlot}</b> · {t.guestName} · {t.partySize} people</span>
                      <StatusBadge status={t.status} />
                    </li>
                  ))}
                </ul>
              )}
            </Card>
            <Card>
              <h2 className="mb-2 font-bold">Meals due</h2>
              {b.mealsDue.length === 0 ? (
                <p className="text-sm text-stone-600">No food orders waiting. (Online food orders switch on once the ordering part of the API is built.)</p>
              ) : (
                <ul className="space-y-1 text-sm">
                  {b.mealsDue.map((o) => (
                    <li key={o.id}><Link className="hover:underline" href={`/admin/orders?q=${o.reference}`}><b>{o.reference}</b> · {o.guestName} · {o.items.length} item{o.items.length === 1 ? "" : "s"} · {o.status.replaceAll("_", " ")}</Link></li>
                  ))}
                </ul>
              )}
            </Card>
          </section>
        </>
      )}

      {/* Numbers over time */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xl font-bold text-[#3E160C]">How it&apos;s going</h2>
          <div className="flex rounded-lg border border-stone-300 bg-white p-0.5" role="group" aria-label="Period">
            {PERIODS.map((p) => (
              <button key={p.days} onClick={() => setDays(p.days)} aria-pressed={days === p.days}
                className={`rounded-md px-3 py-1.5 text-sm ${days === p.days ? "bg-[#3E160C] text-white" : "hover:bg-stone-50"}`}>{p.label}</button>
            ))}
          </div>
        </div>
        {stats.error && <ErrorBox message={stats.error} onRetry={stats.reload} />}
        {stats.loading && !stats.data && <Loading />}
        {stats.data && <StatsView stats={stats.data} />}
      </section>
    </div>
  );
}

function StatsView({ stats }: { stats: Stats }) {
  const t = stats.totals;
  return (
    <>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Tile label="Site visits" value={t.sessions.toLocaleString()} note={`${t.views.toLocaleString()} pages viewed`} />
        <Tile label="Room requests" value={t.roomRequests} note="sent through the website" />
        <Tile label="Room-nights booked" value={t.roomNights} note="confirmed + off-site" />
        <Tile label="Occupancy" value={`${t.occupancy}%`} note={`of ${stats.totalRooms} rooms`} />
        <Tile label="Table bookings" value={t.tableBookings} note="confirmed" />
        <Tile label="Restaurant guests" value={t.covers} note="from table bookings" />
      </div>
      <div className="grid gap-3 lg:grid-cols-2">
        <Card><BarChart title="Site visits" unit="visits" bars={group(stats, (d) => d.sessions)} /></Card>
        <Card><BarChart title="Rooms booked per night" unit="room-nights" bars={group(stats, (d) => d.roomsBooked)} /></Card>
      </div>
      {t.views === 0 && (
        <p className="text-sm text-stone-500">Site visits start counting once the updated website is live. They are counted per day, with nothing stored about the visitor.</p>
      )}
    </>
  );
}

// 7 and 30 days: one bar a day. 3 months: one a week. 12 months: one a month.
function group(stats: Stats, value: (d: StatsDay) => number): Bar[] {
  const fmt = (d: string, f: string) => format(parseISO(d), f);
  if (stats.days <= 30)
    return stats.series.map((d) => ({ label: fmt(d.date, stats.days === 7 ? "EEE" : "d MMM"), detail: fmt(d.date, "EEE d MMM"), value: value(d) }));
  const buckets = new Map<string, { label: string; detail: string; value: number }>();
  stats.series.forEach((d, i) => {
    const key = stats.days === 365 ? d.date.slice(0, 7) : String(Math.floor(i / 7));
    const b = buckets.get(key) ?? {
      label: stats.days === 365 ? fmt(d.date, "MMM") : fmt(d.date, "d MMM"),
      detail: stats.days === 365 ? fmt(d.date, "MMMM yyyy") : `Week from ${fmt(d.date, "d MMM")}`,
      value: 0,
    };
    b.value += value(d);
    buckets.set(key, b);
  });
  return [...buckets.values()];
}

function Tile({ label, value, note, href }: { label: string; value: string | number; note?: string; href?: string }) {
  const body = (
    <div className="h-full rounded-xl border border-stone-200 bg-white p-4 shadow-sm transition hover:border-amber-300">
      <p className="text-sm text-stone-600">{label}</p>
      <p className="mt-1 text-3xl font-bold tabular-nums text-[#3E160C]">{value}</p>
      {note && <p className="mt-1 text-xs text-stone-500">{note}</p>}
    </div>
  );
  return href ? <Link href={href} className="block">{body}</Link> : body;
}
