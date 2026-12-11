// web/components/admin/AmenityIcon.tsx
// Line drawings for room amenities. The SAME names and drawings are in the public website
// (epikaizo-frontend src/components/RoomVisuals.tsx), so the icon picked here is the icon guests see.
// To add one: add it here AND there, with the same name.
import type { ReactNode } from "react";

export const AMENITY_ICONS: { name: string; label: string; svg: ReactNode }[] = [
  { name: "wifi", label: "Wi-Fi", svg: <><path d="M3 9 a13 13 0 0 1 18 0 M6 12.5 a8.5 8.5 0 0 1 12 0 M9 16 a4 4 0 0 1 6 0" /><circle cx="12" cy="19" r="1" /></> },
  { name: "aircon", label: "Air conditioning", svg: <><rect x="3" y="5" width="18" height="7" rx="2" /><path d="M7 15 c0 2 -1 3 -1 4 M12 15 v4 M17 15 c0 2 1 3 1 4" /></> },
  { name: "fan", label: "Fan", svg: <><circle cx="12" cy="10" r="1.5" /><path d="M12 8.5 c0 -4 4 -5 4 -2 s-2.5 3.5 -4 3.5 M13.3 10.8 c3.5 2 2.5 6 0 4.5 s-1.3 -4 -1.3 -4.5 M10.7 10.8 c-3.5 2 -6.5 -1 -3.8 -2.5 s3.8 1.7 3.8 2.5 M12 12 v9 M9 21 h6" /></> },
  { name: "tv", label: "TV", svg: <><rect x="3" y="5" width="18" height="12" rx="2" /><path d="M8 21 h8" /></> },
  { name: "fridge", label: "Fridge", svg: <><rect x="6" y="3" width="12" height="18" rx="2" /><path d="M6 10 h12 M9 6 v2 M9 13 v3" /></> },
  { name: "microwave", label: "Microwave", svg: <><rect x="3" y="6" width="18" height="12" rx="2" /><rect x="5.5" y="8.5" width="9" height="7" rx="1" /><path d="M17.5 9 v1 M17.5 12 v1 M17.5 15 v.5" /></> },
  { name: "kettle", label: "Kettle / tea and coffee", svg: <><path d="M6 19 h11 l-1.5 -9 h-8 z" /><path d="M17 12 c2.5 0 2.5 4 0 4 M9 10 V7 h5 v3" /></> },
  { name: "breakfast", label: "Breakfast", svg: <><path d="M4 10 h12 v3 a5 5 0 0 1 -5 5 h-2 a5 5 0 0 1 -5 -5 z M16 11 h1.5 a2 2 0 0 1 0 4 H15.5 M3 21 h14" /><path d="M8 7 c0 -1 1 -1 1 -2 M12 7 c0 -1 1 -1 1 -2" /></> },
  { name: "bath", label: "Bathroom", svg: <><path d="M4 12 h16 v3 a4 4 0 0 1 -4 4 H8 a4 4 0 0 1 -4 -4 z" /><path d="M6 12 V6 a2 2 0 0 1 4 0" /></> },
  { name: "shower", label: "Shower", svg: <><path d="M5 21 V6 a3 3 0 0 1 3 -3 h2 a3 3 0 0 1 3 3 v1 M10 7 h6" /><path d="M11 11 v1 M13 11 v1 M15 11 v1 M12 14 v1 M14 14 v1 M16 14 v1 M13 17 v1 M15 17 v1" /></> },
  { name: "towel", label: "Towels", svg: <><path d="M6 4 h12 v15 a2 2 0 0 1 -2 2 H8 a2 2 0 0 1 -2 -2 z M6 8 h12 M6 16 h12" /></> },
  { name: "hairdryer", label: "Hairdryer", svg: <><path d="M4 9 a5 5 0 0 1 5 -5 h8 v8 h-8 a5 5 0 0 1 -5 -3 M13 12 l-1 9 h-3 l1 -9 M20 6 v4" /><circle cx="9" cy="8" r="1.5" /></> },
  { name: "iron", label: "Iron", svg: <><path d="M3 17 h16 a2 2 0 0 0 2 -2 c0 -4 -3 -7 -7 -7 H8 M8 8 V6 h8 M3 17 c0 -4 3 -7 7 -7" /></> },
  { name: "closet", label: "Wardrobe", svg: <><rect x="5" y="3" width="14" height="18" rx="1.5" /><path d="M12 3 v18 M10 11 v2 M14 11 v2" /></> },
  { name: "desk", label: "Desk", svg: <><path d="M3 9 h18 M5 9 v11 M19 9 v11 M13 9 v6 h6 M13 12 h6" /><path d="M7 9 V5 h4 v4" /></> },
  { name: "safe", label: "Safe", svg: <><rect x="4" y="4" width="16" height="15" rx="2" /><circle cx="12" cy="11.5" r="3" /><path d="M12 8.5 v1 M6 19 v2 M18 19 v2" /></> },
  { name: "balcony", label: "Balcony", svg: <><path d="M3 12 h18 M5 12 v8 M9 12 v8 M15 12 v8 M19 12 v8 M3 20 h18" /><path d="M7 12 V5 h10 v7" /></> },
  { name: "lounge", label: "Sitting room", svg: <><path d="M4 18 v-6 a2 2 0 0 1 4 0 v2 h8 v-2 a2 2 0 0 1 4 0 v6 z" /><path d="M7 10 V8 a2 2 0 0 1 2 -2 h6 a2 2 0 0 1 2 2 v2 M6 18 v2 M18 18 v2" /></> },
  { name: "parking", label: "Parking", svg: <><rect x="4" y="4" width="16" height="16" rx="3" /><path d="M10 16 V8 h3 a2.5 2.5 0 0 1 0 5 h-3" /></> },
  { name: "laundry", label: "Laundry", svg: <><rect x="4" y="3" width="16" height="18" rx="2" /><circle cx="12" cy="13" r="4.5" /><path d="M7 6 h1 M10 6 h1" /></> },
  { name: "pool", label: "Pool", svg: <><path d="M3 17 c2 -1.5 3 -1.5 4.5 0 s3 1.5 4.5 0 s3 -1.5 4.5 0 s2.5 1.5 4.5 0 M3 21 c2 -1.5 3 -1.5 4.5 0 s3 1.5 4.5 0 s3 -1.5 4.5 0 s2.5 1.5 4.5 0 M8 15 V5 a2 2 0 0 1 4 0 M14 15 V5 a2 2 0 0 1 4 0 M8 9 h6" /></> },
  { name: "garden", label: "Garden", svg: <><path d="M12 21 v-9 M12 12 c-5 0 -7 -3 -7 -7 c4 0 7 2 7 7 M12 14 c4 0 6 -2 6 -5 c-3 0 -6 1.5 -6 5 M5 21 h14" /></> },
  { name: "accessible", label: "Wheelchair access", svg: <><circle cx="11" cy="4" r="1.5" /><path d="M11 7 v6 h5 l2 5 M11 10 h4" /><path d="M8 11 a5 5 0 1 0 6.5 6.5" /></> },
  { name: "no-smoking", label: "No smoking", svg: <><circle cx="12" cy="12" r="9" /><path d="M5.6 5.6 l12.8 12.8 M7 13 h7 v2 H7 z M16 13 v2" /></> },
];

// Older names used by the seed data, so those rooms still get the right drawing.
export const ICON_ALIASES: Record<string, string> = { snowflake: "aircon", coffee: "kettle", car: "parking" };

const byName = new Map(AMENITY_ICONS.map((i) => [i.name, i]));
export const findIcon = (name: string | null) => (name ? byName.get(ICON_ALIASES[name] ?? name) : undefined);

export function AmenityIcon({ icon, className = "h-6 w-6" }: { icon: string | null; className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className={`${className} shrink-0 text-[#8a6a14]`} fill="none"
      stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      {findIcon(icon)?.svg ?? <circle cx="12" cy="12" r="4" />}
    </svg>
  );
}
