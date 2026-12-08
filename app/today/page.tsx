import Link from "next/link";
import DataFreshness from "@/components/DataFreshness";
import { Section, Stat, Table } from "@/components/mc/ui";
import { getLastUpdated } from "@/lib/data-sync";
import { eur, eur2, n } from "@/lib/format";
import { attention, runningCampaigns, weekNumbers } from "@/lib/home";
import { addressProblems } from "@/lib/merch";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const AREA: Record<string, string> = { tour: "Tours", merch: "Merch", fans: "Fans" };

export default async function TodayPage() {
  const [campaigns, week, alerts, addresses, lastUpdated] = await Promise.all([
    runningCampaigns(),
    weekNumbers(),
    attention(),
    addressProblems(14),
    getLastUpdated(),
  ]);
  const needsAttention = alerts.unsent.length + alerts.webhookErrors + alerts.syncErrors.length + addresses.length;

  return (
    <div className="mx-auto max-w-6xl space-y-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Today</h1>
          <p className="mt-1 text-sm text-zinc-400">What&apos;s running and how the last 7 days went.</p>
        </div>
        <DataFreshness lastUpdated={lastUpdated?.toISOString() ?? null} />
      </header>

      {needsAttention > 0 && (
        <div className="space-y-1 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-100">
          <div className="font-medium">Needs attention</div>
          {alerts.unsent.map((o) => (
            <div key={o.orderId}>
              Ticket order <Link className="underline" href={`/tours/rebirth-part-2/tickets/${o.orderId}`}>{o.ref}</Link> paid but tickets not emailed.
            </div>
          ))}
          {alerts.webhookErrors > 0 && (
            <div>
              {alerts.webhookErrors} ticket backend error{alerts.webhookErrors === 1 ? "" : "s"} in the last 3 days —{" "}
              <Link className="underline" href="/tours/rebirth-part-2/tickets">see Tickets</Link>.
            </div>
          )}
          {addresses.length > 0 && (
            <div>
              {addresses.length} recent merch order{addresses.length === 1 ? " has" : "s have"} a shipping address that looks wrong —{" "}
              <Link className="underline" href="/merch/addresses">check before shipping</Link>.
            </div>
          )}
          {alerts.syncErrors.map((s) => (
            <div key={s.key}>
              Data sync &quot;{s.key}&quot; failed: {s.message?.slice(0, 160)} — <Link className="underline" href="/settings">Settings</Link>
            </div>
          ))}
        </div>
      )}

      <section className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Merch · last 7 days" value={`${n(week.merchOrders)} orders`} sub={eur(week.merchRevenue)} />
        <Stat label="Tickets · last 7 days" value={n(week.tickets)} sub={`${eur(week.ticketRevenue)} on mattnash.com`} />
        <Stat label="Registrations · last 7 days" value={n(week.registrations)} />
        <Stat label="New fans · last 7 days" value={n(week.newFans)} />
      </section>

      <Section title="Running now">
        <Table head={["Campaign", "Area", "Spend 7 days", "Results 7 days", "Cost each", "Spend total", "Results total"]} empty={campaigns.length ? undefined : "Nothing is running."}>
          {campaigns.map((c) => (
            <tr key={c.slug}>
              <td>
                <Link href={`/campaigns/${c.slug}`} className="hover:underline">{c.name}</Link>
              </td>
              <td className="text-zinc-400">{AREA[c.area] ?? c.area}</td>
              <td>{eur(c.spend7)}</td>
              <td>{n(c.results7)} <span className="text-xs text-zinc-500">{c.resultLabel}</span></td>
              <td>{c.results7 ? eur2(c.spend7 / c.results7) : "—"}</td>
              <td>{eur(c.spend)}</td>
              <td>{n(c.results)}</td>
            </tr>
          ))}
        </Table>
      </Section>

    </div>
  );
}
