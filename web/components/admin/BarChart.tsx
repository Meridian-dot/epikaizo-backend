// web/components/admin/BarChart.tsx
// A small one-series bar chart (no chart library needed). Hover or tap a bar for its value.
"use client";
import { useState } from "react";

export type Bar = { label: string; detail: string; value: number };

export function BarChart({ title, bars, unit }: { title: string; bars: Bar[]; unit: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...bars.map((b) => b.value));
  // Round the top of the scale to a tidy number for the gridline label.
  const step = Math.pow(10, Math.floor(Math.log10(max)));
  const top = Math.ceil(max / step) * step;
  const W = 600, H = 180, padL = 32, padB = 22, gap = bars.length > 40 ? 1 : 2;
  const bw = (W - padL) / Math.max(1, bars.length);
  const y = (v: number) => (H - padB) * (1 - v / top);
  const shown = hover !== null ? bars[hover] : null;
  const every = Math.ceil(bars.length / 8); // label at most ~8 bars

  return (
    <figure className="min-w-0">
      <figcaption className="mb-1 flex flex-wrap items-baseline justify-between gap-2">
        <span className="font-semibold">{title}</span>
        <span className="text-sm text-stone-600" aria-live="polite">
          {shown ? <><b className="text-stone-900">{shown.value.toLocaleString()}</b> {unit} · {shown.detail}</> : "Hover a bar for details"}
        </span>
      </figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-44 w-full" role="img" aria-label={title} onMouseLeave={() => setHover(null)}>
        {[0, top / 2, top].map((v) => (
          <g key={v}>
            <line x1={padL} x2={W} y1={y(v)} y2={y(v)} stroke="#e7e5e4" strokeWidth="1" />
            <text x={padL - 6} y={y(v) + 4} textAnchor="end" fontSize="11" fill="#78716c">{v.toLocaleString()}</text>
          </g>
        ))}
        {bars.map((b, i) => {
          const x = padL + i * bw + gap / 2;
          const h = Math.max(0, H - padB - y(b.value));
          const w = Math.max(1, bw - gap);
          const r = Math.min(4, w / 2, h);
          return (
            <g key={i} onMouseEnter={() => setHover(i)} onClick={() => setHover(i)}>
              {/* Bigger invisible target than the bar itself */}
              <rect x={padL + i * bw} y={0} width={bw} height={H - padB} fill="transparent" />
              {h > 0 && (
                <path
                  d={`M${x},${H - padB} v${-(h - r)} q0,${-r} ${r},${-r} h${w - 2 * r} q${r},0 ${r},${r} v${h - r} z`}
                  fill={hover === i ? "#8a6a14" : "#B9942C"}
                />
              )}
              {i % every === 0 && (
                <text x={padL + i * bw + bw / 2} y={H - 6} textAnchor="middle" fontSize="11" fill="#78716c">{b.label}</text>
              )}
            </g>
          );
        })}
        <line x1={padL} x2={W} y1={H - padB} y2={H - padB} stroke="#a8a29e" strokeWidth="1" />
      </svg>
      <details className="text-sm text-stone-600">
        <summary className="cursor-pointer">Show as a table</summary>
        <table className="mt-2 w-full text-left">
          <tbody>
            {bars.map((b, i) => (
              <tr key={i} className="border-t border-stone-100"><td className="py-1">{b.detail}</td><td className="py-1 text-right">{b.value.toLocaleString()}</td></tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
