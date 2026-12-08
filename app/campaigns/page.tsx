import Link from "next/link";
import DataFreshness from "@/components/DataFreshness";
import { Pill, Section, Table } from "@/components/mc/ui";
import { getCampaigns, type CampaignSummary } from "@/lib/campaigns";
import { getLastUpdated } from "@/lib/data-sync";
import { eur, eur2, n, showDate } from "@/lib/format";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const TONE: Record<string, "live" | "ended" | "planned"> = { live: "live", ended: "ended", planned: "planned" };
const KIND: Record<string, string> = { signup: "Sign-ups", tickets: "Ticket sales", merch: "Merch" };

function CampaignTable({ rows, showWeek }: { rows: CampaignSummary[]; showWeek: boolean }) {
  return (
    <Table head={["Campaign", "Kind", ...(showWeek ? ["Spend 7 days", "Results 7 days"] : []), "Spend", "Results", "Cost each", "Revenue"]}>
      {rows.map((c) => (
        <tr key={c.slug} className="hover:bg-white/[0.02]">
          <td>
            <Link href={`/campaigns/${c.slug}`} className="font-medium hover:underline">{c.name}</Link>
            <div className="text-xs text-zinc-500">
              {c.tourName ?? (c.area === "merch" ? "Merch" : "")}
              {c.firstSpend ? ` · ${showDate(c.firstSpend)}${c.status !== "live" && c.lastSpend ? ` – ${showDate(c.lastSpend, true)}` : ""}` : ""}
            </div>
          </td>
          <td className="text-zinc-400">{KIND[c.type] ?? c.type}</td>
          {showWeek && (
            <>
              <td>{eur(c.spend7)}</td>
              <td>{n(c.results7)}</td>
            </>
          )}
          <td>{eur(c.spend)}</td>
          <td>{n(c.results)} <span className="text-xs text-zinc-500">{c.resultLabel}</span></td>
          <td>{c.results ? eur2(c.spend / c.results) : "—"}</td>
          <td>{c.revenue ? eur(c.revenue) : "—"}</td>
        </tr>
      ))}
    </Table>
  );
}

export default async function CampaignsPage() {
  const [all, lastUpdated] = await Promise.all([getCampaigns(), getLastUpdated()]);
  const groups = [
    { key: "live", title: "Running", rows: all.filter((c) => c.status === "live") },
    { key: "planned", title: "Planned", rows: all.filter((c) => c.status === "planned") },
    { key: "ended", title: "Ended", rows: all.filter((c) => c.status === "ended" || c.status === "finished") },
  ];

  return (
    <div className="mx-auto max-w-6xl space-y-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Campaigns</h1>
          <p className="mt-1 text-sm text-zinc-400">Every campaign with its ad spend and what it brought in — sign-ups, tickets or merch orders.</p>
        </div>
        <DataFreshness lastUpdated={lastUpdated?.toISOString() ?? null} />
      </header>
      {groups.map((g) =>
        g.rows.length ? (
          <Section key={g.key} title={g.title} action={<Pill tone={TONE[g.key]}>{g.rows.length}</Pill>}>
            <CampaignTable rows={g.rows} showWeek={g.key === "live"} />
          </Section>
        ) : null
      )}
    </div>
  );
}
