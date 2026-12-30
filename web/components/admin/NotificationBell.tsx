// web/components/admin/NotificationBell.tsx
// The bell in the top bar. Checks for new website bookings every 30 seconds, shows a pop-up on the
// page for each new one, and (when staff allow it) a pop-up from the browser while another tab or
// program is in front. The dashboard must be open somewhere for these to appear.
"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { NotificationItem, Notifications } from "@/types/api";
import { getNotifications } from "@/lib/admin-api";
import { niceDate, windhoekTime } from "@/lib/format";
import { useAdmin } from "./AdminContext";

const SEEN_KEY = "epk-notifications-seen"; // when this browser last opened the bell
const EVERY_MS = 30_000;
const TITLE = { room: "New room request", table: "New table request", event: "New event enquiry", order: "New food order" } as const;
const KIND = { staff_alert: "To staff", guest_received: "To guest: request received", guest_decision: "To guest: answer" } as const;

export const notificationHref = (n: Pick<NotificationItem, "type" | "id" | "reference">) =>
  n.type === "room" ? `/admin/bookings/rooms/${n.id}` : n.type === "table" ? `/admin/bookings/tables/${n.id}` : n.type === "order" ? `/admin/orders?q=${n.reference}` : "/admin/enquiries";
const line = (n: NotificationItem) => `${n.reference} · ${n.guestName}`;
const when = (n: NotificationItem) => [n.date ? niceDate(n.date) : "", n.detail].filter(Boolean).join(" · ");

export function NotificationBell() {
  const { refreshSummary } = useAdmin();
  const router = useRouter();
  const [data, setData] = useState<Notifications | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);
  const [toasts, setToasts] = useState<NotificationItem[]>([]);
  const [seen, setSeen] = useState(() => localStorage.getItem(SEEN_KEY) ?? "");
  const [permission, setPermission] = useState(() => ("Notification" in window ? Notification.permission : "unsupported"));
  const newest = useRef<string | null>(null); // newest request already known in this tab
  const box = useRef<HTMLDivElement>(null);

  const check = useCallback(async () => {
    let next: Notifications;
    try { next = await getNotifications(); } catch { setFailed(true); return; } // tried again in 30 seconds
    setFailed(false);
    setData(next);
    const known = newest.current;
    newest.current = next.items[0]?.createdAt ?? known ?? "";
    if (known === null) return; // first load: nothing is "just in"
    const fresh = next.items.filter((n) => n.createdAt > known);
    if (!fresh.length) return;
    refreshSummary();
    setToasts((t) => [...fresh, ...t].slice(0, 4));
    if ("Notification" in window && Notification.permission === "granted" && document.hidden) {
      for (const n of fresh) {
        try {
          const pop = new Notification(TITLE[n.type], { body: `${line(n)}\n${when(n)}`, tag: n.reference, icon: "/logo.png" });
          pop.onclick = () => { window.focus(); const href = notificationHref(n); if (href) router.push(href); pop.close(); };
        } catch { /* some phones only allow pop-ups from an installed app */ }
      }
    }
  }, [refreshSummary, router]);

  useEffect(() => {
    const first = setTimeout(check, 0);
    const timer = setInterval(check, EVERY_MS);
    return () => { clearTimeout(first); clearInterval(timer); };
  }, [check]);

  // Close the list when clicking elsewhere or pressing Escape.
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", key);
    return () => { document.removeEventListener("mousedown", away); document.removeEventListener("keydown", key); };
  }, [open]);

  function toggle() {
    if (!open && data?.items[0]) {
      localStorage.setItem(SEEN_KEY, data.items[0].createdAt);
      setSeen(data.items[0].createdAt);
      setToasts([]);
    }
    setOpen(!open);
  }

  const unread = data?.items.filter((n) => n.createdAt > seen).length ?? 0;

  return (
    <div ref={box} className="relative">
      <button onClick={toggle} aria-expanded={open} aria-label={`Notifications${unread ? `, ${unread} new` : ""}`}
        className="relative flex h-11 w-11 items-center justify-center rounded-full text-[#3E160C] hover:bg-amber-50">
        <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M6 9a6 6 0 0 1 12 0c0 6 2 7 2 7H4s2-1 2-7M10 20a2 2 0 0 0 4 0" />
        </svg>
        {unread > 0 && <span className="absolute right-0.5 top-0.5 rounded-full bg-red-600 px-1.5 text-xs font-bold text-white">{unread}</span>}
      </button>

      {open && (
        <div className="fixed inset-x-3 top-16 z-50 max-h-[75vh] overflow-y-auto rounded-2xl border border-stone-200 bg-white p-4 shadow-2xl sm:absolute sm:inset-x-auto sm:right-0 sm:top-12 sm:w-96">
          <h2 className="font-display text-xl text-[#3E160C]">Notifications</h2>
          {failed && <p className="mt-1 text-sm text-red-700">Can&apos;t check for new bookings right now. Trying again every 30 seconds.</p>}
          {permission === "default" && (
            <button onClick={() => Notification.requestPermission().then(setPermission)}
              className="mt-2 w-full rounded-lg bg-[#3E160C] px-3 py-2 text-sm font-medium text-white hover:bg-[#5a2214]">
              Turn on pop-ups on this computer
            </button>
          )}
          {permission === "granted" && <p className="mt-1 text-xs text-stone-500">Pop-ups are on while the dashboard is open in this browser.</p>}
          {permission === "denied" && <p className="mt-1 text-xs text-stone-500">Pop-ups are blocked in this browser&apos;s settings for this site.</p>}

          <ul className="mt-3 divide-y divide-stone-100">
            {data?.items.length === 0 && <li className="py-2 text-sm text-stone-600">No bookings yet.</li>}
            {data?.items.map((n) => {
              const href = notificationHref(n);
              const body = (
                <>
                  <span className="block font-medium">{line(n)}</span>
                  <span className="block text-xs text-stone-600">{TITLE[n.type].replace("New ", "")} · {when(n)}</span>
                  <span className="block text-xs text-stone-500">{windhoekTime(n.createdAt)} · {n.status}</span>
                </>
              );
              return (
                <li key={n.reference} className="py-2">
                  {href ? <Link href={href} onClick={() => setOpen(false)} className="block rounded-lg px-1 hover:bg-stone-50">{body}</Link> : <div className="px-1">{body}</div>}
                </li>
              );
            })}
          </ul>

          <h3 className="mt-4 border-t border-stone-200 pt-3 font-semibold">Booking emails</h3>
          {data && !data.emailsOn && <p className="mt-1 text-sm text-stone-600">Emails are not switched on yet. The Developer page says what is missing.</p>}
          {data?.emailsOn && data.emails.length === 0 && <p className="mt-1 text-sm text-stone-600">On. Nothing sent yet.</p>}
          <ul className="mt-1 divide-y divide-stone-100 text-sm">
            {data?.emails.map((e) => (
              <li key={e.id} className="py-2">
                <span className={e.status === "failed" ? "font-medium text-red-700" : "font-medium text-green-800"}>{e.status === "failed" ? "Not sent" : "Sent"}</span>
                <span> · {KIND[e.kind]} · {e.reference}</span>
                <span className="block break-all text-xs text-stone-500">{e.recipient} · {windhoekTime(e.createdAt)}{e.error ? ` · ${e.error}` : ""}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {toasts.length > 0 && (
        <ul aria-live="polite" className="fixed bottom-4 right-4 z-50 w-80 max-w-[calc(100vw-2rem)] space-y-2">
          {toasts.map((n) => {
            const href = notificationHref(n);
            const gone = () => setToasts((t) => t.filter((x) => x.reference !== n.reference));
            return (
              <li key={n.reference} className="flex items-start gap-2 rounded-xl border-l-4 border-[#B9942C] bg-white p-3 shadow-xl">
                <span className="min-w-0 flex-1">
                  <b className="block text-[#3E160C]">{TITLE[n.type]}</b>
                  <span className="block text-sm">{line(n)}</span>
                  <span className="block text-xs text-stone-600">{when(n)}</span>
                  {href && <Link href={href} onClick={gone} className="text-sm font-medium underline">Open</Link>}
                </span>
                <button onClick={gone} aria-label="Dismiss" className="px-2 text-lg text-stone-500 hover:text-stone-900">×</button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
