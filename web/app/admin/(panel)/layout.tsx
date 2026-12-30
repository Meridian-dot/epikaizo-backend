// web/app/admin/(panel)/layout.tsx
// Wraps every admin screen except the login page: checks the login, shows the top bar.
// The "(panel)" folder name has brackets, so it does NOT appear in the web address.
"use client";
import { Suspense, useCallback, useEffect, useState, type ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import type { Summary, User } from "@/types/api";
import { getSummary, logout, me } from "@/lib/admin-api";
import { ApiError } from "@/lib/api";
import { errorMessage } from "@/lib/use-load";
import { AdminContext } from "@/components/admin/AdminContext";
import { NotificationBell } from "@/components/admin/NotificationBell";
import { todayInWindhoek } from "@/lib/format";
import { themeFor } from "@/lib/themes";
import { ErrorBox, Loading } from "@/components/admin/ui";

type NavItem = { href: string; label: string; also?: string; badge?: (s: Summary) => number | undefined; managerOnly?: boolean };
const NAV: NavItem[] = [
  { href: "/admin", label: "Dashboard" },
  { href: "/admin/calendar", label: "Calendar", also: "/admin/bookings", badge: (s) => s.pendingRoomRequests + s.pendingTableRequests },
  { href: "/admin/orders", label: "Food orders", badge: (s) => s.newOrders },
  { href: "/admin/enquiries", label: "Events" },
  { href: "/admin/rooms", label: "Rooms" },
  { href: "/admin/menu", label: "Menu" },
  { href: "/admin/content", label: "Website" },
  { href: "/admin/settings", label: "Settings", managerOnly: true },
  { href: "/admin/developer", label: "Developer", managerOnly: true },
];

// Newer Next.js versions need a <Suspense> wrapper around anything that reads the web address.
export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={<Loading />}>
      <AdminShell>{children}</AdminShell>
    </Suspense>
  );
}

function AdminShell({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [user, setUser] = useState<User | null>(null);
  const [error, setError] = useState("");
  const [summary, setSummary] = useState<Summary | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);

  // 1. Who is logged in? If nobody, go to the login page.
  useEffect(() => {
    me()
      .then(setUser)
      .catch((e) => {
        if (e instanceof ApiError && e.status === 401) router.replace(`/admin/login?next=${encodeURIComponent(pathname)}`);
        else setError(errorMessage(e));
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 2. The counts in the top bar. A failure here is not serious, so it is ignored.
  const refreshSummary = useCallback(() => { getSummary().then(setSummary).catch(() => {}); }, []);
  useEffect(() => { if (user) refreshSummary(); }, [user, refreshSummary, pathname]);

  async function doLogout() {
    await logout().catch(() => {});
    router.replace("/admin/login");
  }

  if (error) return <div className="p-6"><ErrorBox message={error} onRetry={() => window.location.reload()} /></div>;
  if (!user) return <Loading />;

  const items = NAV.filter((n) => !n.managerOnly || user.role === "manager");
  const isActive = (n: NavItem) =>
    n.href === "/admin" ? pathname === "/admin" : pathname.startsWith(n.href) || (!!n.also && pathname.startsWith(n.also));
  const theme = themeFor(todayInWindhoek());

  const links = (big: boolean) => items.map((n) => {
    const count = summary && n.badge ? n.badge(summary) : undefined;
    return (
      <li key={n.href}>
        <Link href={n.href} onClick={() => setMenuOpen(false)} aria-current={isActive(n) ? "page" : undefined}
          className={`flex items-center gap-1.5 whitespace-nowrap rounded-full px-3 transition ${big ? "py-3" : "py-2 text-[15px]"} ${isActive(n) ? "bg-[#3E160C] text-white" : "text-stone-700 hover:bg-amber-50 hover:text-[#3E160C]"}`}>
          {n.label}
          {!!count && <span className="rounded-full bg-red-600 px-1.5 text-xs font-bold leading-5 text-white">{count}</span>}
        </Link>
      </li>
    );
  });

  return (
    <AdminContext.Provider value={{ user, summary, refreshSummary }}>
      <div className="min-h-screen bg-stone-100 text-stone-900 print:bg-white">
        {/* One bar across the top, so the page below gets the full width. It stays put while the page scrolls. */}
        <header className="sticky top-0 z-30 bg-white shadow-sm print:hidden">
          <div className="mx-auto flex h-16 max-w-[1600px] items-center gap-3 px-4 md:px-8">
            <Link href="/admin" className="shrink-0" aria-label="Epikaizo Guest House, dashboard">
              <Image src="/logo.png" alt="Epikaizo Guest House" width={855} height={292} priority className="h-11 w-auto" />
            </Link>
            <nav aria-label="Main" className="hidden flex-1 xl:block"><ul className="flex justify-center gap-0.5">{links(false)}</ul></nav>
            <span className="ml-auto hidden text-right text-sm leading-tight sm:block">
              <b className="block font-medium">{user.name}</b>
              <span className="text-xs text-stone-500">{user.role === "manager" ? "Manager" : "Staff"}</span>
            </span>
            <span className="ml-auto sm:ml-0"><NotificationBell /></span>
            <button onClick={doLogout} className="hidden rounded-full border border-stone-300 px-3 py-1.5 text-sm hover:bg-stone-50 sm:block">Log out</button>
            <button aria-expanded={menuOpen} onClick={() => setMenuOpen(!menuOpen)} className="rounded-full border border-stone-300 px-4 py-2 text-sm xl:hidden">Menu</button>
          </div>
          {menuOpen && (
            <nav aria-label="Main" className="max-h-[calc(100vh-4rem)] overflow-y-auto border-t border-stone-200 p-3 xl:hidden">
              <ul className="grid gap-1 sm:grid-cols-2">{links(true)}</ul>
              <button onClick={doLogout} className="mt-2 w-full rounded-full border border-stone-300 px-3 py-3 sm:hidden">Log out</button>
            </nav>
          )}
          <div aria-hidden className={theme ? "h-1.5" : "h-0.5"} style={{ background: theme?.strip ?? "#B9942C" }} />
        </header>
        {theme && <p className="bg-white/60 py-1 text-center text-sm text-[#3E160C] print:hidden">{theme.greeting}</p>}
        <main className="mx-auto max-w-[1600px] p-4 md:p-8 print:max-w-none print:p-0">{children}</main>
      </div>
    </AdminContext.Provider>
  );
}
