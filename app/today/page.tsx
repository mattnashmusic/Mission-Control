import Link from "next/link";
import DataFreshness from "@/components/DataFreshness";
import { Bar, Section, Stat, Table } from "@/components/mc/ui";
import { getLastUpdated } from "@/lib/data-sync";
import { eur, eur2, n, showDate } from "@/lib/format";
import { attention, nextShows, runningCampaigns, weekNumbers } from "@/lib/home";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const AREA: Record<string, string> = { tour: "Tours", merch: "Merch", fans: "Fans" };

export default async function TodayPage() {
  const [campaigns, week, alerts, shows, lastUpdated] = await Promise.all([
    runningCampaigns(),
    weekNumbers(),
    attention(),
    nextShows(),
    getLastUpdated(),
  ]);
  const needsAttention = alerts.unsent.length + alerts.webhookErrors + alerts.syncErrors.length;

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
                {c.tourSlug ? (
                  <Link href={`/tours/${c.tourSlug}/campaigns`} className="hover:underline">{c.name}</Link>
                ) : c.slug === "fsh-funnel" ? (
                  <Link href="/fsh" className="hover:underline">{c.name}</Link>
                ) : (
                  c.name
                )}
              </td>
              <td className="text-zinc-400">{AREA[c.area] ?? c.area}</td>
              <td>{eur(c.spend7)}</td>
              <td>{n(c.results7)} <span className="text-xs text-zinc-500">{c.resultLabel}</span></td>
              <td>{c.results7 ? eur2(c.spend7 / c.results7) : "—"}</td>
              <td>{eur(c.spendTotal)}</td>
              <td>{n(c.resultsTotal)}</td>
            </tr>
          ))}
        </Table>
      </Section>

      <Section title="Next shows">
        <Table head={["Show", "Date", "Tickets", "Sold"]}>
          {shows.map((s) => (
            <tr key={s.slug}>
              <td>
                <Link href={`/tours/${s.tour}/shows/${s.slug}`} className="hover:underline">{s.city}</Link>
              </td>
              <td className="text-zinc-400">{showDate(s.date, true)}</td>
              <td className="text-zinc-400">{s.ticketing === "own" ? "mattnash.com" : s.ticketing === "venue" ? "Venue" : "Eventbrite"}</td>
              <td>
                <span className="inline-flex items-center gap-3">
                  {n(s.sold)}{s.capacity ? ` / ${n(s.capacity)}` : ""} <Bar value={s.sold} max={s.capacity} />
                </span>
              </td>
            </tr>
          ))}
        </Table>
      </Section>
    </div>
  );
}
