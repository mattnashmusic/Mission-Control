import Link from "next/link";
import { notFound } from "next/navigation";
import { Pill, Section, Stat, Table } from "@/components/mc/ui";
import { eur, eur2, n } from "@/lib/format";
import { getTour, getTourCampaigns, getTourShows } from "@/lib/tours";

export const dynamic = "force-dynamic";

const STATUS_TONE: Record<string, "live" | "ended" | "planned"> = { live: "live", ended: "ended", planned: "planned" };

export default async function TourCampaigns({ params }: { params: Promise<{ tour: string }> }) {
  const { tour: slug } = await params;
  const tour = await getTour(slug);
  if (!tour) notFound();
  const shows = await getTourShows(tour);
  const campaigns = await getTourCampaigns(tour, shows);

  if (campaigns.length === 0) return <p className="text-sm text-zinc-500">No campaigns for this tour yet.</p>;

  return (
    <div className="space-y-10">
      {campaigns.map((c) => (
        <Section
          key={c.id}
          title={c.name}
          action={
            <span className="flex items-center gap-3">
              <Pill tone={STATUS_TONE[c.status] ?? "plain"}>{c.status}</Pill>
              <Link href={`/campaigns/${c.slug}`} className="text-xs text-zinc-400 hover:text-white">Open campaign →</Link>
            </span>
          }
        >
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Stat label="Ad spend" value={eur(c.spend)} />
            <Stat label="Link clicks" value={n(c.linkClicks)} sub={c.linkClicks ? `${eur2(c.spend / c.linkClicks)} per click` : undefined} />
            <Stat label={c.resultLabel === "tickets" ? "Tickets sold" : "Sign-ups"} value={n(c.results)} />
            <Stat label={`Cost per ${c.resultLabel === "tickets" ? "ticket" : "sign-up"}`} value={c.results ? eur2(c.spend / c.results) : "—"} />
          </div>
          {c.perShow.length > 0 ? (
            <Table head={["Show", "Spend", "Link clicks", c.resultLabel === "tickets" ? "Tickets" : "Sign-ups", "Cost each", "Click → result"]}>
              {c.perShow.map((r) => (
                <tr key={r.showId ?? "none"}>
                  <td>{r.city}</td>
                  <td>{eur(r.spend)}</td>
                  <td>{n(r.linkClicks)}</td>
                  <td>{n(r.results)}</td>
                  <td>{r.results ? eur2(r.spend / r.results) : "—"}</td>
                  <td>{r.linkClicks ? `${Math.round((r.results / r.linkClicks) * 100)}%` : "—"}</td>
                </tr>
              ))}
            </Table>
          ) : (
            <p className="text-sm text-zinc-500">No ad sets or results yet{c.status === "planned" ? " — this campaign hasn't started." : "."}</p>
          )}
        </Section>
      ))}
    </div>
  );
}
