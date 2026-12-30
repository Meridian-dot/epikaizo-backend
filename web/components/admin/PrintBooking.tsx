// web/components/admin/PrintBooking.tsx
// "Print for guest" and "Print staff copy" buttons, and the A4 page they print.
// The page itself is only visible on paper (or in the print preview / saved PDF).
"use client";
/* eslint-disable @next/next/no-img-element */
import { useState } from "react";
import { flushSync } from "react-dom";
import { getSettings } from "@/lib/admin-api";
import { useLoad } from "@/lib/use-load";
import { windhoekTime } from "@/lib/format";
import { Button } from "./ui";

type Rows = [string, string][];
type Props = {
  title: string; reference: string; status: string;
  guestRows: Rows;   // on both copies
  staffRows: Rows;   // only on the staff copy: contact details, who answered, ...
  guestNote: string; // what the guest wrote
};

export function PrintBooking({ title, reference, status, guestRows, staffRows, guestNote }: Props) {
  const [copy, setCopy] = useState<"guest" | "staff">("guest");
  const settings = useLoad(getSettings);
  const s = settings.data;
  const print = (which: "guest" | "staff") => { flushSync(() => setCopy(which)); window.print(); };
  const rows = copy === "staff" ? [...guestRows, ...staffRows] : guestRows;
  const waiting = status === "pending" || status === "expired";

  return (
    <>
      <div className="flex flex-wrap gap-2 print:hidden">
        <Button variant="secondary" onClick={() => print("guest")}>Print for guest</Button>
        <Button variant="secondary" onClick={() => print("staff")}>Print staff copy</Button>
      </div>
      <section className="hidden text-black print:block">
        <img src="/logo.png" alt="Epikaizo Guest House" className="mb-6 h-20" />
        <h1 className="font-display text-3xl">{title}</h1>
        <p className="mb-6 mt-1 text-lg">Reference <b>{reference}</b>{copy === "staff" && " · Staff copy"}</p>
        {waiting && <p className="mb-4 border-2 border-black p-2 font-bold">Not confirmed yet</p>}
        {(status === "declined" || status === "cancelled") && <p className="mb-4 border-2 border-black p-2 font-bold uppercase">{status}</p>}
        <table className="w-full text-left"><tbody>
          {rows.map(([k, v]) => <tr key={k} className="border-b border-stone-300 align-top"><th className="w-48 py-2 pr-4 font-normal text-stone-600">{k}</th><td className="py-2 font-medium">{v}</td></tr>)}
        </tbody></table>
        {copy === "staff" && guestNote && <><h2 className="mt-6 font-bold">Guest&apos;s note</h2><p className="whitespace-pre-wrap break-words">{guestNote}</p></>}
        {s && (
          <p className="mt-10 border-t border-stone-300 pt-3 text-sm">
            {copy === "guest" && <>Check-in from {s.checkInTime}, check-out by {s.checkOutTime}.<br /></>}
            Epikaizo Guest House · {s.contact.address}<br />{s.contact.phone} · {s.contact.email}
          </p>
        )}
        {copy === "staff" && <p className="mt-2 text-xs text-stone-500">Printed {windhoekTime(new Date().toISOString())}</p>}
      </section>
    </>
  );
}
