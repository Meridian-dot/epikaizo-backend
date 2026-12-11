// web/components/admin/HotelDoodles.tsx
// A repeating background of little hotel drawings (like a chat-app wallpaper): bed, key, bell,
// suitcase, coffee, plate, palm tree, sun, room-service cloche, door sign, towel, wine, map pin...
// Drawn here as SVG, so there are no image files to load.

const D = (props: { x: number; y: number; r?: number; s?: number; children: React.ReactNode }) => (
  <g transform={`translate(${props.x} ${props.y}) rotate(${props.r ?? 0}) scale(${props.s ?? 1})`}>{props.children}</g>
);

export function HotelDoodles({ className = "" }: { className?: string }) {
  return (
    <svg aria-hidden="true" className={`pointer-events-none absolute inset-0 h-full w-full ${className}`}>
      <defs>
        <pattern id="hotel-doodles" width="260" height="260" patternUnits="userSpaceOnUse">
          <g fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
            {/* bed */}
            <D x={14} y={18} r={-8}><path d="M0 22 V4 M0 14 h36 a4 4 0 0 1 4 4 v4 M0 22 h40 M40 22 v4 M0 22 v4" /><rect x="4" y="7" width="10" height="7" rx="3" /></D>
            {/* key with tag */}
            <D x={100} y={14} r={20}><circle cx="6" cy="6" r="6" /><path d="M12 6 h22 M28 6 v5 M33 6 v4" /><path d="M-2 2 l-8 -6 l-6 8 l8 6 z" /></D>
            {/* reception bell */}
            <D x={180} y={20}><path d="M0 24 h34 M3 22 a14 14 0 0 1 28 0 z M17 8 v-3 M13 5 h8" /></D>
            {/* suitcase */}
            <D x={226} y={70} r={10}><rect x="0" y="6" width="26" height="20" rx="3" /><path d="M8 6 V2 h10 v4 M0 14 h26 M5 26 v3 M21 26 v3" /></D>
            {/* coffee cup */}
            <D x={20} y={86} r={6}><path d="M0 4 h20 v10 a8 8 0 0 1 -8 8 h-4 a8 8 0 0 1 -8 -8 z M20 7 h3 a4 4 0 0 1 0 8 h-3 M-2 26 h26" /><path d="M6 -6 c0 -3 3 -3 3 -6 M12 -6 c0 -3 3 -3 3 -6" /></D>
            {/* fork, plate, knife */}
            <D x={78} y={80}><circle cx="20" cy="16" r="13" /><circle cx="20" cy="16" r="8" /><path d="M0 4 v8 a3 3 0 0 0 6 0 V4 M3 4 v26 M40 4 c-4 4 -4 10 0 12 v14" /></D>
            {/* palm tree */}
            <D x={150} y={74} r={-6}><path d="M14 40 c2 -12 2 -22 -2 -30 M12 10 c-8 -6 -14 -2 -16 2 M12 10 c-4 -8 2 -12 8 -10 M12 10 c6 -6 14 -4 16 2 M12 10 c8 0 12 6 10 10 M0 40 h28" /></D>
            {/* sun */}
            <D x={212} y={142}><circle cx="10" cy="10" r="6" /><path d="M10 -2 v4 M10 18 v4 M-2 10 h4 M18 10 h4 M2 2 l3 3 M15 15 l3 3 M18 2 l-3 3 M2 18 l3 -3" /></D>
            {/* room-service cloche */}
            <D x={14} y={150} r={-4}><path d="M0 22 h38 M3 20 a16 16 0 0 1 32 0 M19 4 v-2" /><circle cx="19" cy="1" r="2" /></D>
            {/* do-not-disturb door hanger */}
            <D x={82} y={140} r={14}><path d="M0 8 a8 8 0 0 1 16 0 v30 h-16 z" /><circle cx="8" cy="8" r="4" /><path d="M4 22 h8 M4 27 h6" /></D>
            {/* wine glass */}
            <D x={132} y={150} r={-12}><path d="M0 0 h16 c0 10 -3 14 -8 14 c-5 0 -8 -4 -8 -14 M8 14 v12 M2 26 h12" /></D>
            {/* stars */}
            <D x={168} y={132}><path d="M8 0 l2.4 5 l5.6 .8 l-4 3.9 l1 5.5 l-5 -2.6 l-5 2.6 l1 -5.5 l-4 -3.9 l5.6 -.8 z" /></D>
            <D x={30} y={60} s={0.6}><path d="M8 0 l2.4 5 l5.6 .8 l-4 3.9 l1 5.5 l-5 -2.6 l-5 2.6 l1 -5.5 l-4 -3.9 l5.6 -.8 z" /></D>
            {/* folded towels */}
            <D x={20} y={214} r={4}><rect x="0" y="0" width="30" height="8" rx="3" /><rect x="2" y="8" width="26" height="8" rx="3" /><path d="M8 0 v8 M10 8 v8" /></D>
            {/* map pin */}
            <D x={82} y={208}><path d="M10 28 c-8 -10 -10 -14 -10 -18 a10 10 0 0 1 20 0 c0 4 -2 8 -10 18 z" /><circle cx="10" cy="10" r="3.5" /></D>
            {/* plane */}
            <D x={130} y={206} r={-20}><path d="M0 12 h34 a4 4 0 0 0 0 -4 h-34 M14 8 l-6 -10 h4 l12 10 M14 12 l-6 10 h4 l12 -10 M2 8 l-3 -5 h3 l4 5" /></D>
            {/* toothbrush + cup */}
            <D x={190} y={198} r={8}><path d="M2 12 h14 l-2 16 h-10 z M8 12 V0 M5 0 h6" /></D>
            {/* hanger */}
            <D x={228} y={226} r={-10}><path d="M14 6 a3 3 0 1 1 3 3 v3 l14 9 h-34 z" /></D>
            {/* tiny dots to fill gaps */}
            <circle cx="62" cy="40" r="1.5" /><circle cx="140" cy="50" r="1.5" /><circle cx="246" cy="30" r="1.5" />
            <circle cx="60" cy="128" r="1.5" /><circle cx="196" cy="110" r="1.5" /><circle cx="118" cy="250" r="1.5" />
          </g>
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill="url(#hotel-doodles)" />
    </svg>
  );
}
