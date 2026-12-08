import DataFreshness from "@/components/DataFreshness";
import { getLastUpdated } from "@/lib/data-sync";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const SYNC_LABELS: Record<string, string> = {
  "shopify-orders": "Shopify orders (last 2 days)",
  "core-refresh": "Fans, fan activity and own ticket sales",
  "meta-adsets": "Meta ad spend per ad set",
  "manual-sales": "Venue ticket counts (manual)",
  "eventbrite-freeze": "Rebirth Part 1 Eventbrite sales (kept for good)",
  "eventbrite-history": "Older Eventbrite events → fans (once)",
  "mailerlite-fans": "MailerLite subscribers → fans (daily)",
};

function when(date: Date | null) {
  if (!date) return "—";
  return new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Europe/Amsterdam",
  }).format(date);
}

export default async function SettingsPage() {
  const [states, lastUpdated, fans, activities, dailySales, adSetDays] = await Promise.all([
    prisma.syncState.findMany({ orderBy: { key: "asc" } }),
    getLastUpdated(),
    prisma.fan.count(),
    prisma.fanActivity.count(),
    prisma.showDailySales.count(),
    prisma.metaAdSetDaily.count(),
  ]);
  const known = new Map(states.map((s) => [s.key, s]));

  return (
    <div className="mx-auto max-w-4xl space-y-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Settings</h1>
          <p className="mt-1 text-sm text-zinc-400">Where Mission Control&apos;s data comes from and when it last updated.</p>
        </div>
        <DataFreshness lastUpdated={lastUpdated?.toISOString() ?? null} />
      </header>

      <section className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {[
          ["Fans", fans],
          ["Fan actions", activities],
          ["Show sales days", dailySales],
          ["Ad set days", adSetDays],
        ].map(([label, value]) => (
          <div key={label as string} className="rounded-xl border border-[#222] bg-[#111] p-4">
            <div className="text-xs text-zinc-500">{label}</div>
            <div className="mt-1 text-2xl font-semibold tabular-nums">{Number(value).toLocaleString("en-GB")}</div>
          </div>
        ))}
      </section>

      <section className="overflow-x-auto rounded-xl border border-[#222] bg-[#111]">
        <table className="w-full text-left text-sm">
          <thead className="text-xs text-zinc-500">
            <tr>
              <th className="px-4 py-3 font-medium">Data</th>
              <th className="px-4 py-3 font-medium">Status</th>
              <th className="px-4 py-3 font-medium">Last success</th>
              <th className="px-4 py-3 font-medium">Detail</th>
            </tr>
          </thead>
          <tbody>
            {Object.entries(SYNC_LABELS).map(([key, label]) => {
              const s = known.get(key);
              const tone =
                s?.status === "ok" ? "text-emerald-300" : s?.status === "error" ? "text-red-300" : "text-zinc-400";
              return (
                <tr key={key} className="border-t border-[#222] align-top">
                  <td className="px-4 py-3">{label}</td>
                  <td className={`px-4 py-3 ${tone}`}>{s?.status ?? "not run yet"}</td>
                  <td className="whitespace-nowrap px-4 py-3 text-zinc-400">{when(s?.lastSuccessAt ?? null)}</td>
                  <td className="max-w-xs break-words px-4 py-3 text-xs text-zinc-500">{s?.message ?? ""}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>
    </div>
  );
}
