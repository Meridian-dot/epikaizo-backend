// web/components/admin/Modal.tsx
// A pop-up in the centre of the screen. Escape or Close shuts it.
"use client";
import { useEffect, useRef, type ReactNode } from "react";
import { Button } from "./ui";

export function Modal({ title, onClose, wide, children }: { title: string; onClose: () => void; wide?: boolean; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  useEffect(() => { close.current = onClose; });
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    box.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") close.current(); };
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden"; // the page behind stays still
    return () => { document.removeEventListener("keydown", onKey); document.body.style.overflow = ""; before?.focus(); };
  }, []);
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/50 p-3 sm:p-6">
      <div ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title}
        className={`flex max-h-full w-full flex-col rounded-2xl bg-white shadow-2xl outline-none ${wide ? "max-w-4xl" : "max-w-2xl"}`}>
        <div className="flex items-center justify-between gap-3 border-b border-stone-200 px-5 py-3">
          <h2 className="font-display text-2xl text-[#3E160C]">{title}</h2>
          <Button variant="secondary" onClick={onClose}>Close</Button>
        </div>
        <div className="overflow-y-auto p-5">{children}</div>
      </div>
    </div>
  );
}
