import Link from "next/link";
import { notFound } from "next/navigation";
import DataFreshness from "@/components/DataFreshness";
import DailyChart from "@/components/mc/DailyChart";
import { Pill, Section, Stat, Table } from "@/components/mc/ui";
import { getCampaignDetail } from "@/lib/campaigns";
import { getLastUpdated } from "@/lib/data-sync";
import { dateTime, eur, eur2, n, showDate } from "@/lib/format";
import { getTour, getTourCampaigns, getTourShows } from "@/lib/tours";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const TONE: Record<string, "live" | "ended" | "planned"> = { live: "live", ended: "ended", planned: "planned" };
const BAR_LABEL: Record<string, string> = { signup: "Sign-ups", tickets: "Tickets", merch: "Orders" };

export default async function CampaignPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const [data, lastUpdated] = await Promise.all([getCampaignDetail(slug), getLastUpdated()]);
  if (!data) notFound();
  const { campaign: c, summary: s, daily, adSets, sources, latest, products, pages, from } = data;

  // Tour campaigns: results per show (same numbers as the tour's Campaigns tab).
  let perShow: Awaited<ReturnType<typeof getTourCampaigns>>[number]["perShow"] = [];
  if (c.tour) {
    const tour = await getTour(c.tour.slug);
    if (tour) {
      const shows = await getTourShows(tour);
      perShow = (await getTourCampaigns(tour, shows)).find((x) => x.slug === c.slug)?.perShow ?? [];
    }
  }
  const unit = s.resultLabel === "tickets" ? "ticket" : s.resultLabel === "orders" ? "order" : "sign-up";

  return (
    <div className="mx-auto max-w-6xl space-y-8">
      <header className="space-y-2">
        <Link href="/campaigns" className="text-xs text-zinc-500 hover:text-white">← Campaigns</Link>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-bold">{c.name}</h1>
            <Pill tone={TONE[c.status] ?? "plain"}>{c.status}</Pill>
          </div>
          <DataFreshness lastUpdated={lastUpdated?.toISOString() ?? null} />
        </div>
        <p className="text-sm text-zinc-400">
          {c.tour ? <Link href={`/tours/${c.tour.slug}`} className="hover:underline">{c.tour.name}</Link> : c.area === "merch" ? "Merch" : ""}
          {s.firstSpend ? ` · ads since ${showDate(s.firstSpend, true)}` : ""}
          {c.notes ? ` · ${c.notes}` : ""}
          {c.type === "merch" && from ? ` · counting orders from ${showDate(from, true)}` : ""}
        </p>
      </header>

      <section className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Ad spend" value={eur(s.spend)} sub={c.status === "live" ? `${eur(s.spend7)} in the last 7 days` : undefined} />
        <Stat label={BAR_LABEL[c.type] ?? "Results"} value={n(s.results)} sub={c.status === "live" ? `${n(s.results7)} in the last 7 days` : undefined} />
        <Stat label={`Cost per ${unit}`} value={s.results ? eur2(s.spend / s.results) : "—"} sub={s.linkClicks ? `${eur2(s.spend / s.linkClicks)} per click` : undefined} />
        {c.type === "signup" ? (
          <Stat label="Link clicks" value={n(s.linkClicks)} sub={s.linkClicks ? `${Math.round((s.results / s.linkClicks) * 100)}% signed up` : undefined} />
        ) : (
          <Stat label="Revenue" value={eur(s.revenue)} sub={s.spend ? `${(s.revenue / s.spend).toFixed(1)}× ad spend` : undefined} />
        )}
      </section>

      <Section title={`${BAR_LABEL[c.type] ?? "Results"} and ad spend per day`}>
        <DailyChart points={daily} barLabel={BAR_LABEL[c.type] ?? "Results"} />
        {c.type === "merch" && (
          <p className="text-xs text-zinc-500">
            Orders = every store order containing this campaign&apos;s products since its ads started; one order can show up under FSH funnel and the vinyl retarget.
          </p>
        )}
      </Section>

      {perShow.length > 0 && (
        <Section title="Per show">
          <Table head={["Show", "Spend", "Link clicks", BAR_LABEL[c.type] ?? "Results", "Cost each"]}>
            {perShow.map((r) => (
              <tr key={r.showId ?? "none"}>
                <td>{r.city}</td>
                <td>{eur(r.spend)}</td>
                <td>{n(r.linkClicks)}</td>
                <td>{n(r.results)}</td>
                <td>{r.results ? eur2(r.spend / r.results) : "—"}</td>
              </tr>
            ))}
          </Table>
        </Section>
      )}

      {sources.length > 0 && (
        <Section title="Sign-ups per page">
          <Table head={["Page", "City", "Sign-ups", "Last 7 days"]}>
            {sources.map((r, i) => (
              <tr key={i}>
                <td className="font-mono text-xs">{r.source ?? "—"}</td>
                <td>{r.city ?? "—"}</td>
                <td>{n(r.n)}</td>
                <td>{n(r.week)}</td>
              </tr>
            ))}
          </Table>
        </Section>
      )}

      {products.length > 0 && (
        <Section title="Products">
          <Table head={["Product", "Units", "Orders", "Revenue"]}>
            {products.map((p) => (
              <tr key={p.title}>
                <td>{p.title}</td>
                <td>{n(p.units)}</td>
                <td>{n(p.orders)}</td>
                <td>{eur(p.revenue)}</td>
              </tr>
            ))}
          </Table>
        </Section>
      )}

      <Section title={`Ad sets · ${adSets.length}`}>
        <Table
          head={["Ad set", "Show", "Spend", "Last 7 days", "Budget now", "Link clicks", "Last spend"]}
          empty={adSets.length ? undefined : "No ad sets linked yet — they're picked up from Meta on the next refresh."}
        >
          {adSets.map((a) => (
            <tr key={a.adSetId}>
              <td className="max-w-[280px] truncate" title={a.adSetId}>{a.name ?? a.adSetId}</td>
              <td className="text-zinc-400">{a.show ?? "—"}</td>
              <td>{eur(a.spend)}</td>
              <td>{eur(a.spend7)}</td>
              <td>{a.budget ? `${eur(a.budget)}/day` : "—"}</td>
              <td>{n(a.clicks)}</td>
              <td className="text-zinc-400">{a.last ? showDate(a.last) : "—"}</td>
            </tr>
          ))}
        </Table>
      </Section>

      {latest.length > 0 && (
        <Section title="Latest sign-ups">
          <Table head={["Name", "City", "Page", "When"]}>
            {latest.map((r, i) => (
              <tr key={i}>
                <td>
                  <Link href={`/fans/${r.fanId}`} className="hover:underline">{r.name ?? r.email}</Link>
                  {r.name && <div className="text-xs text-zinc-500">{r.email}</div>}
                </td>
                <td>{r.city ?? "—"}</td>
                <td className="font-mono text-xs text-zinc-400">{r.source ?? "—"}</td>
                <td className="whitespace-nowrap text-zinc-400">{dateTime(r.at)}</td>
              </tr>
            ))}
          </Table>
        </Section>
      )}

      {pages.length > 0 && sources.length === 0 && (
        <Section title="Pages">
          <Table head={["Page", "Kind", "Show"]}>
            {pages.map((p) => (
              <tr key={p.id}>
                <td className="font-mono text-xs">{p.pageSlug}</td>
                <td className="text-zinc-400">{p.kind === "bridge" ? "Bridge page" : p.kind === "form" ? "Sign-up form" : p.kind}</td>
                <td>{p.show?.city ?? "—"}</td>
              </tr>
            ))}
          </Table>
        </Section>
      )}
    </div>
  );
}
