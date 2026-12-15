import { eur, n, showDate } from "@/lib/format";
import type { DailyPoint } from "@/lib/tours";

// Monday of the week a date falls in ("2026-12-15" -> "2026-12-14").
function weekStart(dateKey: string) {
  const d = new Date(`${dateKey}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}

// Tickets per day as bars (with the count on top), ad spend per day as a line (own scale),
// and a weekly total under each Monday–Sunday week. Server-rendered SVG.
export default function DailyChart({
  points,
  height = 200,
  barLabel = "Tickets",
  spendLabel = "Ad spend",
}: {
  points: DailyPoint[];
  height?: number;
  barLabel?: string;
  spendLabel?: string;
}) {
  if (points.length === 0) {
    return <div className="rounded-xl border border-[#222] bg-[#111] px-4 py-10 text-center text-sm text-zinc-500">No sales or ad spend yet.</div>;
  }
  const W = 800;
  const weekRow = 34;
  const H = height + weekRow;
  const pad = { top: 16, bottom: 22 + weekRow, left: 4, right: 4 };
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
  const showCounts = step >= 12;
  const totalTickets = points.reduce((s, p) => s + p.tickets, 0);
  const totalSpend = points.reduce((s, p) => s + p.spend, 0);

  // Group the visible days into Monday–Sunday weeks.
  const weeks: Array<{ start: string; first: number; last: number; tickets: number; spend: number }> = [];
  points.forEach((p, i) => {
    const key = weekStart(p.date);
    const current = weeks[weeks.length - 1];
    if (current && current.start === key) {
      current.last = i;
      current.tickets += p.tickets;
      current.spend += p.spend;
    } else {
      weeks.push({ start: key, first: i, last: i, tickets: p.tickets, spend: p.spend });
    }
  });
  const weekTop = H - weekRow + 2;

  return (
    <div className="rounded-xl border border-[#222] bg-[#111] p-4">
      <div className="mb-2 flex flex-wrap gap-4 text-xs text-zinc-400">
        <span className="flex items-center gap-1.5"><span className="inline-block h-2.5 w-2.5 rounded-sm bg-white/80" /> {barLabel} per day · {n(totalTickets)}</span>
        <span className="flex items-center gap-1.5"><span className="inline-block h-0.5 w-3 bg-sky-400" /> {spendLabel} per day · {eur(totalSpend)}</span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={`${barLabel} and ${spendLabel.toLowerCase()} per day`}>
        {points.map((p, i) => {
          const h = (p.tickets / maxTickets) * innerH;
          const top = pad.top + innerH - h;
          return (
            <g key={p.date}>
              <rect x={x(i) - barW / 2} y={top} width={barW} height={Math.max(0, h)} rx={1} className="fill-white/80">
                <title>{`${showDate(p.date)}: ${p.tickets} ${barLabel.toLowerCase()}, ${eur(p.spend)} ${spendLabel.toLowerCase()}`}</title>
              </rect>
              {showCounts && p.tickets > 0 && (
                <text x={x(i)} y={top - 3} textAnchor="middle" className="fill-zinc-300" fontSize={10}>
                  {p.tickets}
                </text>
              )}
              {i % labelEvery === 0 && (
                <text x={x(i)} y={pad.top + innerH + 15} textAnchor="middle" className="fill-zinc-500" fontSize={11}>
                  {showDate(p.date).replace(/^\w+ /, "")}
                </text>
              )}
            </g>
          );
        })}
        <path d={line} fill="none" className="stroke-sky-400" strokeWidth={1.5} />
        {weeks.map((w) => {
          const left = pad.left + w.first * step + 1;
          const width = (w.last - w.first + 1) * step - 2;
          return (
            <g key={w.start}>
              <rect x={left} y={weekTop} width={Math.max(0, width)} height={weekRow - 6} rx={4} className="fill-white/[0.04] stroke-[#2a2a2a]" strokeWidth={1}>
                <title>{`Week of ${showDate(w.start)}: ${w.tickets} ${barLabel.toLowerCase()}, ${eur(w.spend)} ${spendLabel.toLowerCase()}`}</title>
              </rect>
              {width >= 40 && (
                <text x={left + width / 2} y={weekTop + (weekRow - 6) / 2 + 4} textAnchor="middle" className="fill-emerald-300" fontSize={11} fontWeight={600}>
                  {width >= 90 ? `${n(w.tickets)} ${barLabel.toLowerCase()}` : n(w.tickets)}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}
