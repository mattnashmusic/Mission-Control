import Link from "next/link";
import type { ReactNode } from "react";

export function Stat({ label, value, sub, tone }: { label: string; value: ReactNode; sub?: ReactNode; tone?: "good" | "warn" | "bad" }) {
  const toneClass = tone === "good" ? "text-emerald-300" : tone === "warn" ? "text-amber-300" : tone === "bad" ? "text-red-300" : "";
  return (
    <div className="rounded-xl border border-[#222] bg-[#111] p-4">
      <div className="text-xs text-zinc-500">{label}</div>
      <div className={`mt-1 text-2xl font-semibold tabular-nums ${toneClass}`}>{value}</div>
      {sub && <div className="mt-1 text-xs text-zinc-500">{sub}</div>}
    </div>
  );
}

export function Section({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <div className="flex items-end justify-between gap-4">
        <h2 className="text-sm font-semibold uppercase tracking-[0.12em] text-zinc-400">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export function Table({ head, children, empty }: { head: ReactNode[]; children: ReactNode; empty?: string }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-[#222] bg-[#111]">
      <table className="w-full min-w-[640px] text-left text-sm">
        <thead className="text-xs text-zinc-500">
          <tr>
            {head.map((h, i) => (
              <th key={i} className={`whitespace-nowrap px-4 py-3 font-medium ${i > 0 ? "text-right" : ""}`}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="[&>tr]:border-t [&>tr]:border-[#222] [&_td]:px-4 [&_td]:py-3 [&_td:not(:first-child)]:text-right [&_td]:tabular-nums">
          {children}
        </tbody>
      </table>
      {empty && <div className="px-4 py-6 text-center text-sm text-zinc-500">{empty}</div>}
    </div>
  );
}

const OUTLOOK: Record<string, string> = {
  green: "bg-emerald-400",
  amber: "bg-amber-400",
  red: "bg-red-400",
  grey: "bg-zinc-600",
};
export function Dot({ status }: { status: string }) {
  return <span className={`inline-block h-2 w-2 rounded-full ${OUTLOOK[status] ?? OUTLOOK.grey}`} />;
}

export function Bar({ value, max }: { value: number; max: number | null }) {
  const width = max && max > 0 ? Math.min(100, (value / max) * 100) : 0;
  return (
    <div className="ml-auto h-1.5 w-24 overflow-hidden rounded-full bg-[#222]">
      <div className="h-full rounded-full bg-white/70" style={{ width: `${width}%` }} />
    </div>
  );
}

export function Pill({ children, tone = "plain" }: { children: ReactNode; tone?: "plain" | "live" | "ended" | "planned" }) {
  const cls =
    tone === "live"
      ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
      : tone === "planned"
        ? "border-sky-500/30 bg-sky-500/10 text-sky-300"
        : tone === "ended"
          ? "border-[#333] bg-[#181818] text-zinc-400"
          : "border-[#333] bg-[#181818] text-zinc-300";
  return <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs ${cls}`}>{children}</span>;
}

export function TabLink({ href, active, children }: { href: string; active: boolean; children: ReactNode }) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={`whitespace-nowrap border-b-2 px-1 pb-3 text-sm ${active ? "border-white font-semibold text-white" : "border-transparent text-zinc-400 hover:text-white"}`}
    >
      {children}
    </Link>
  );
}
