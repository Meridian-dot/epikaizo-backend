// web/components/admin/IconPicker.tsx
// A grid of amenity icons to choose from. Used on the room page.
"use client";
import { AMENITY_ICONS, AmenityIcon, findIcon } from "./AmenityIcon";

export function IconPicker({ value, onPick, onClose }: { value: string | null; onPick: (icon: string | null) => void; onClose: () => void }) {
  const current = findIcon(value)?.name ?? null;
  return (
    <div className="mt-2 rounded-lg border border-stone-200 bg-stone-50 p-3">
      <div className="mb-2 flex items-center justify-between">
        <p className="text-sm font-medium">Choose an icon</p>
        <button type="button" className="text-sm underline" onClick={onClose}>Close</button>
      </div>
      <div className="grid grid-cols-4 gap-1 sm:grid-cols-6">
        {AMENITY_ICONS.map((i) => (
          <button key={i.name} type="button" title={i.label} onClick={() => onPick(i.name)}
            className={`flex flex-col items-center gap-1 rounded-lg p-2 text-[11px] leading-tight hover:bg-amber-50 ${current === i.name ? "bg-amber-100 ring-2 ring-amber-600" : "bg-white"}`}>
            <AmenityIcon icon={i.name} />
            <span className="text-center text-stone-600">{i.label}</span>
          </button>
        ))}
        <button type="button" onClick={() => onPick(null)}
          className={`flex flex-col items-center gap-1 rounded-lg p-2 text-[11px] hover:bg-amber-50 ${current === null ? "bg-amber-100 ring-2 ring-amber-600" : "bg-white"}`}>
          <AmenityIcon icon={null} />
          <span className="text-stone-600">No icon</span>
        </button>
      </div>
    </div>
  );
}
