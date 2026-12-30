// web/app/admin/(panel)/developer/page.tsx  ->  /admin/developer  (manager only)
// Is everything connected and working? For the developers, and for staff to read out when they call for help.
"use client";
import { useState } from "react";
import type { Diagnostics } from "@/types/api";
import { getDiagnostics } from "@/lib/admin-api";
import { PARTNERS } from "@/lib/partners";
import { useLoad } from "@/lib/use-load";
import { useAdmin } from "@/components/admin/AdminContext";
import { Button, Card, ErrorBox, Loading, PageTitle } from "@/components/admin/ui";

const APIS: [string, string][] = [
  ["GET /public/rooms, /public/menu, /public/content/:key, /public/settings", "What the website shows"],
  ["GET /rooms/:id/availability, /public/restaurant/slots", "Free rooms and seats"],
  ["POST /public/bookings/rooms, /public/bookings/tables, /public/orders, /public/event-enquiries", "Requests from the website"],
  ["POST /public/visits", "Counts page views"],
  ["/auth/login, /auth/logout, /auth/me", "Staff login"],
  ["/admin/rooms, /setups, /amenities, /photos, /uploads", "Rooms and photos"],
  ["/admin/bookings/rooms, /bookings/tables, /bookings/period, /calendar", "Bookings and the calendar"],
  ["/admin/blocked-dates, /table-blocks", "Blocked rooms and restaurant seats"],
  ["/admin/menu/categories, /menu/items", "Menu"],
  ["/admin/content, /settings, /users", "Website text, settings and logins"],
  ["/admin/brief, /stats, /summary, /notifications, /diagnostics", "Dashboard, bell and this page"],
];

export default function DeveloperPage() {
  const { user } = useAdmin();
  if (user.role !== "manager") return <ErrorBox message="Only a manager can see this page." />;
  return <Developer />;
}

function uptime(s: number) {
  if (s < 3600) return `${Math.floor(s / 60)} min`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ${Math.floor((s % 3600) / 60)} min`;
  return `${Math.floor(s / 86400)} days`;
}

function checks(d: Diagnostics): { name: string; state: "ok" | "off" | "problem"; text: string; rows: [string, string][] }[] {
  const p = d.photos, e = d.emails;
  return [
    { name: "API", state: "ok", text: "Answering requests.",
      rows: [["Address", d.api.address], ["Mode", d.api.environment], ["Running for", uptime(d.api.uptimeSeconds)], ["Node.js", d.api.node]] },
    { name: "Database", state: d.database.ok ? "ok" : "problem", text: d.database.ok ? "Connected." : "Not connected.",
      rows: [["Answer time", `${d.database.responseMs} ms`], ["PostgreSQL", d.database.version], ["Migrations applied", d.database.migrations === null ? "Unknown" : String(d.database.migrations)]] },
    { name: "Photos", state: !p.ok || p.brokenLinks ? "problem" : "ok",
      text: !p.ok ? "Uploaded photos are lost each time the API restarts. Set CLOUDINARY_URL on the API's host."
        : p.brokenLinks ? `${p.brokenLinks} saved photo${p.brokenLinks === 1 ? " points" : "s point"} at a developer's computer. Remove and upload again.` : "Uploads are stored safely.",
      rows: [["Stored in", p.storage === "cloudinary" ? "Cloudinary" : "The API's own disk"], ["Photos", String(p.total)]] },
    { name: "Booking emails", state: !e.on ? "off" : e.failed30Days || !e.staffRecipients ? "problem" : "ok",
      text: !e.on ? "Switched off. Set BREVO_API_KEY and EMAIL_FROM on the API's host."
        : !e.staffRecipients ? "On, but no staff address. Fill in the email under Settings, or set BOOKING_ALERT_EMAILS."
        : e.failed30Days ? "Some emails failed. The bell shows why." : "On.",
      rows: [["Staff addresses told", String(e.staffRecipients)], ["Sent, last 30 days", String(e.sent30Days)], ["Failed, last 30 days", String(e.failed30Days)], ["Link to the dashboard", e.dashboardLink ? "Yes" : "No (set DASHBOARD_URL)"]] },
  ];
}
const DOT = { ok: ["bg-green-600", "Working"], off: ["bg-stone-400", "Off"], problem: ["bg-red-600", "Needs attention"] } as const;

function Developer() {
  const info = useLoad(getDiagnostics);
  const [copied, setCopied] = useState(false);
  return (
    <div className="space-y-6">
      <PageTitle action={
        <span className="flex gap-2">
          {info.data && <Button variant="secondary" onClick={() => navigator.clipboard.writeText(JSON.stringify(info.data, null, 2)).then(() => setCopied(true)).catch(() => {})}>{copied ? "Copied" : "Copy for the developer"}</Button>}
          <Button onClick={info.reload} busy={info.loading}>Check again</Button>
        </span>
      }>Developer</PageTitle>
      {info.error && <ErrorBox message={info.error} onRetry={info.reload} />}
      {info.loading && !info.data && <Loading />}
      {info.data && (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {checks(info.data).map((c) => (
            <Card key={c.name}>
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-lg font-bold">{c.name}</h2>
                <span className="flex items-center gap-1.5 text-sm"><span className={`h-2.5 w-2.5 rounded-full ${DOT[c.state][0]}`} aria-hidden />{DOT[c.state][1]}</span>
              </div>
              <p className="mt-1 text-sm text-stone-700">{c.text}</p>
              <dl className="mt-3 space-y-1 text-sm">
                {c.rows.map(([k, v]) => <div key={k} className="flex justify-between gap-3"><dt className="text-stone-500">{k}</dt><dd className="break-all text-right font-medium">{v}</dd></div>)}
              </dl>
            </Card>
          ))}
        </div>
      )}
      <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
        <Card>
          <h2 className="mb-2 text-lg font-bold">APIs in use</h2>
          <ul className="divide-y divide-stone-100 text-sm">
            {APIS.map(([path, what]) => <li key={path} className="grid gap-x-4 py-2 sm:grid-cols-[3fr_2fr]"><code className="break-words text-xs leading-5">{path}</code><span className="text-stone-600">{what}</span></li>)}
          </ul>
          <p className="mt-2 text-sm text-stone-500">Full details are in docs/api.md in the epikaizo-backend repository.</p>
        </Card>
        <Card>
          <h2 className="mb-2 text-lg font-bold">Other services</h2>
          <ul className="space-y-2 text-sm">
            {PARTNERS.map((p) => (
              <li key={p.name} className="flex items-center justify-between gap-2"><span><b className="font-medium">{p.name}</b> · {p.what}</span>
                <span className={p.status === "live" ? "text-green-800" : "text-stone-500"}>{p.status === "live" ? "Built in" : "Planned"}</span></li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}
