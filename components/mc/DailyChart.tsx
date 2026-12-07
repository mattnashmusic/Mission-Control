import { eur, n, showDate } from "@/lib/format";
import type { DailyPoint } from "@/lib/tours";

// Tickets per day as bars, ad spend per day as a line (own scale). Server-rendered SVG.
export default function DailyChart({
  points,
  height = 180,
  barLabel = "Tickets",
}: {
  points: DailyPoint[];
  height?: number;
  barLabel?: string;
}) {
  if (points.length === 0) {
    return <div className="rounded-xl border border-[#222] bg-[#111] px-4 py-10 text-center text-sm text-zinc-500">No sales or ad spend yet.</div>;
  }
  const W = 800;
  const H = height;
  const pad = { top: 12, bottom: 22, left: 4, right: 4 };
  const innerW = W - pad.left - pad.right;
  const innerH = H - pad.top - pad.bottom;
  const maxTickets = Math.max(1, ...points.map((p) => p.tickets));
  const maxSpend = Math.max(1, ...points.map((p) => p.spend));
  const step = innerW / points.length;
  const barW = Math.max(1, step * 0.7);
  const x = (i: number) => pad.left + i * step + step / 2;
  const ySpend = (v: number) => pad.top + innerH - (v / maxSpend) * innerH;
  const line = points.map((p, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)},${ySpend(p.spend).toFixed(1)}`).join(" ");
  const labelEvery = Math.max(1, Math.ceil(points.length / 8));
  const totalTickets = points.reduce((s, p) => s + p.tickets, 0);
  const totalSpend = points.reduce((s, p) => s + p.spend, 0);

  return (
    <div className="rounded-xl border border-[#222] bg-[#111] p-4">
      <div className="mb-2 flex flex-wrap gap-4 text-xs text-zinc-400">
        <span className="flex items-center gap-1.5"><span className="inline-block h-2.5 w-2.5 rounded-sm bg-white/80" /> {barLabel} per day · {n(totalTickets)}</span>
        <span className="flex items-center gap-1.5"><span className="inline-block h-0.5 w-3 bg-sky-400" /> Ad spend per day · {eur(totalSpend)}</span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label="Tickets and ad spend per day">
        {points.map((p, i) => {
          const h = (p.tickets / maxTickets) * innerH;
          return (
            <g key={p.date}>
              <rect x={x(i) - barW / 2} y={pad.top + innerH - h} width={barW} height={Math.max(0, h)} rx={1} className="fill-white/80">
                <title>{`${showDate(p.date)}: ${p.tickets} ${barLabel.toLowerCase()}, ${eur(p.spend)} ad spend`}</title>
              </rect>
              {i % labelEvery === 0 && (
                <text x={x(i)} y={H - 6} textAnchor="middle" className="fill-zinc-500" fontSize={11}>
                  {showDate(p.date).replace(/^\w+ /, "")}
                </text>
              )}
            </g>
          );
        })}
        <path d={line} fill="none" className="stroke-sky-400" strokeWidth={1.5} />
      </svg>
    </div>
  );
}
