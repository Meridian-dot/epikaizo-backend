// web/app/admin/(panel)/enquiries/page.tsx  ->  /admin/enquiries  (meetings and events requests from the website)
"use client";
import { useState } from "react";
import type { EventEnquiry } from "@/types/api";
import { getEnquiries, setEnquiryStatus } from "@/lib/admin-api";
import { niceDate, windhoekTime } from "@/lib/format";
import { errorMessage, useLoad } from "@/lib/use-load";
import { Button, Card, ErrorBox, Loading, PageTitle } from "@/components/admin/ui";

export default function EnquiriesPage() {
  const [all, setAll] = useState(false);
  const list = useLoad(() => getEnquiries(all ? undefined : "new"), [all]);
  return (
    <div className="space-y-4">
      <PageTitle>Event enquiries</PageTitle>
      <label className="flex items-center gap-2"><input type="checkbox" className="h-5 w-5" checked={all} onChange={(e) => setAll(e.target.checked)} /> Show the ones already dealt with</label>
      {list.loading && !list.data && <Loading />}
      {list.error && <ErrorBox message={list.error} onRetry={list.reload} />}
      {list.data?.items.length === 0 && <p className="text-stone-600">No enquiries waiting.</p>}
      <ul className="grid items-start gap-3 lg:grid-cols-2 xl:grid-cols-3">
        {list.data?.items.map((e) => <li key={e.id}><EnquiryCard enquiry={e} onChanged={list.reload} /></li>)}
      </ul>
    </div>
  );
}

function EnquiryCard({ enquiry: e, onChanged }: { enquiry: EventEnquiry; onChanged: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function mark() {
    setBusy(true); setError("");
    try { await setEnquiryStatus(e.id, e.status === "new" ? "handled" : "new"); onChanged(); } catch (err) { setError(errorMessage(err)); }
    setBusy(false);
  }
  return (
    <Card>
      <p className="text-lg font-bold">{e.guestName}{e.organisation && ` · ${e.organisation}`}</p>
      <p className="text-sm text-stone-600">{e.reference} · sent {windhoekTime(e.createdAt)}</p>
      <p className="mt-2">{e.date ? niceDate(e.date) : "No date yet"}{e.people ? ` · about ${e.people} people` : ""}</p>
      <p className="my-3 whitespace-pre-wrap break-words">{e.message}</p>
      <p className="text-sm"><a className="underline" href={`tel:${e.phone}`}>{e.phone}</a>{e.email && <> · <a className="break-all underline" href={`mailto:${e.email}?subject=${encodeURIComponent(`Your event enquiry ${e.reference}`)}`}>{e.email}</a></>}</p>
      {e.handledBy && <p className="mt-1 text-sm text-stone-500">Dealt with by {e.handledBy.name}</p>}
      {error && <div className="mt-2"><ErrorBox message={error} /></div>}
      <div className="mt-3"><Button busy={busy} onClick={mark}>{e.status === "new" ? "Mark as dealt with" : "Put it back on the list"}</Button></div>
    </Card>
  );
}
