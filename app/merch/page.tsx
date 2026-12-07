import Link from "next/link";
import DailyChart from "@/components/mc/DailyChart";
import DataFreshness from "@/components/DataFreshness";
import { Section, Stat, Table } from "@/components/mc/ui";
import { getLastUpdated } from "@/lib/data-sync";
import { dateTime, eur, eur2, n } from "@/lib/format";
import { addressProblems, merchDaily, merchOrders, merchProducts, merchSummary } from "@/lib/merch";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const SHOPIFY_ORDER = (id: string) => `https://admin.shopify.com/store/ypfvvv-es/orders/${id}`;
const RANGES = [7, 30, 90] as const;

export default async function MerchPage({ searchParams }: { searchParams: Promise<{ days?: string; q?: string }> }) {
  const params = await searchParams;
  const days = RANGES.includes(Number(params.days) as 7 | 30 | 90) ? Number(params.days) : 30;
  const q = params.q ?? "";
  const [summary, daily, products, orders, lastUpdated, addresses] = await Promise.all([
    merchSummary(days),
    merchDaily(days),
    merchProducts(days),
    merchOrders(q),
    getLastUpdated(),
    addressProblems(14),
  ]);

  return (
    <div className="mx-auto max-w-6xl space-y-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Merch</h1>
          <p className="mt-1 text-sm text-zinc-400">Store orders (everything except tickets) and the FSH ads that drive them.</p>
        </div>
        <div className="flex items-center gap-4">
          <div className="flex gap-1">
            {RANGES.map((r) => (
              <Link
                key={r}
                href={`/merch?days=${r}`}
                className={`rounded-md border px-2 py-1 text-xs ${r === days ? "border-white/40 text-white" : "border-[#333] text-zinc-400 hover:text-white"}`}
              >
                {r} days
              </Link>
            ))}
          </div>
          <DataFreshness lastUpdated={lastUpdated?.toISOString() ?? null} />
        </div>
      </header>

      <Link
        href="/merch/addresses"
        className={`block rounded-xl border px-4 py-3 text-sm ${addresses.length ? "border-amber-500/30 bg-amber-500/10 text-amber-100" : "border-[#222] bg-[#111] text-zinc-400"}`}
      >
        {addresses.length
          ? `⚠ ${addresses.length} recent order${addresses.length === 1 ? " has" : "s have"} a shipping address that looks wrong — check before shipping →`
          : "Address check: every recent shipping address looks fine →"}
      </Link>

      <section className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Orders" value={n(summary.orders)} sub={`${n(summary.units)} items · ${n(summary.customers)} customers`} />
        <Stat label="Merch revenue" value={eur(summary.revenue)} sub={`${eur2(summary.orders ? summary.revenue / summary.orders : null)} per order`} />
        <Stat label="FSH ad spend" value={eur(summary.spend)} />
        <Stat
          label="Ad cost per order"
          value={summary.orders ? eur2(summary.spend / summary.orders) : "—"}
          sub={summary.spend ? `${(summary.revenue / summary.spend).toFixed(1)}× return on ad spend` : undefined}
        />
      </section>

      <Section title={`Orders and FSH ad spend per day · last ${days} days`}>
        <DailyChart points={daily} barLabel="Orders" />
      </Section>

      <Section title="Products">
        <Table head={["Product", "Units", "Orders", "Revenue"]} empty={products.length ? undefined : "No sales in this period."}>
          {products.map((p) => (
            <tr key={p.title}>
              <td>{p.title}</td>
              <td>{n(p.units)}</td>
              <td>{n(p.orders)}</td>
              <td>{eur(p.revenue)}</td>
            </tr>
          ))}
        </Table>
        <p className="text-xs text-zinc-500">Signed and unsigned versions are counted together.</p>
      </Section>

      <Section title="Orders">
        <form className="flex gap-2">
          <input type="hidden" name="days" value={days} />
          <input name="q" defaultValue={q} placeholder="Search order number, name or email" className="w-full max-w-md rounded-lg border border-[#333] bg-[#111] px-3 py-2 text-sm outline-none focus:border-white/40" />
          <button className="rounded-lg border border-[#333] px-3 py-2 text-sm text-zinc-300 hover:text-white">Search</button>
        </form>
        <Table head={["Order", "Customer", "Items", "Country", "Total", "When"]} empty={orders.length ? undefined : "No orders match."}>
          {orders.map((o) => (
            <tr key={o.id}>
              <td>
                <a href={SHOPIFY_ORDER(o.id)} target="_blank" rel="noreferrer" className="hover:underline">{o.name} ↗</a>
              </td>
              <td>
                {o.customer ?? "—"}
                <div className="text-xs text-zinc-500">{o.email}</div>
              </td>
              <td className="max-w-xs truncate text-xs text-zinc-400" title={o.items}>{o.items}</td>
              <td className="text-zinc-400">{o.country ?? "—"}</td>
              <td>{eur2(o.total)}</td>
              <td className="whitespace-nowrap text-zinc-400">{dateTime(o.at)}</td>
            </tr>
          ))}
        </Table>
        <p className="text-xs text-zinc-500">
          New orders are pulled from Shopify whenever data is more than 15 minutes old. Shipping and stock stay on the Classic pages for now.
        </p>
      </Section>
    </div>
  );
}
