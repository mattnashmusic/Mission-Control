import Link from "next/link";
import { notFound } from "next/navigation";
import DailyChart from "@/components/mc/DailyChart";
import { Bar, Dot, Section, Stat, Table } from "@/components/mc/ui";
import { eur, eur2, n, pct, showDate } from "@/lib/format";
import { getDaily, getTour, getTourAdSpend, getTourShows, totals } from "@/lib/tours";

export const dynamic = "force-dynamic";

const TICKETING_LABEL: Record<string, string> = { own: "mattnash.com", eventbrite: "Eventbrite", venue: "Venue" };

function change(now: number, before: number) {
  if (before === 0) return now > 0 ? "new this week" : "no sales either week";
  const diff = (now - before) / before;
  return `${diff >= 0 ? "+" : ""}${Math.round(diff * 100)}% vs the week before (${n(before)})`;
}

export default async function TourOverview({ params }: { params: Promise<{ tour: string }> }) {
  const { tour: slug } = await params;
  const tour = await getTour(slug);
  if (!tour) notFound();

  const [shows, daily, spend] = await Promise.all([getTourShows(tour), getDaily(tour), getTourAdSpend(tour)]);
  const t = totals(shows, spend.spend);
  const finished = tour.status === "finished";
  const own = shows.filter((s) => s.ticketing === "own").length;
  const salesDays = daily.filter((d) => d.tickets > 0).length;
  const recent = finished ? daily : daily.slice(-42);

  return (
    <div className="space-y-8">
      <section className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat
          label="Tickets sold"
          value={`${n(t.sold)} / ${n(t.capacity)}`}
          sub={`${pct(t.capacity ? t.sold / t.capacity : null)} of capacity · ${shows.length} shows${own ? `, ${own} on mattnash.com` : ""}`}
        />
        <Stat label="Ticket revenue" value={eur(t.revenue)} sub="face value, no booking fees" />
        <Stat
          label="Ad spend"
          value={eur(t.adSpend)}
          sub={`${eur2(t.cpt)} per ticket${tour.blendedCptTarget ? ` · target ${eur2(tour.blendedCptTarget)}` : ""}`}
          tone={t.cpt && tour.blendedCptTarget ? (t.cpt <= tour.blendedCptTarget ? "good" : "warn") : undefined}
        />
        {finished ? (
          <Stat label="Checked in" value={n(shows.reduce((s, x) => s + x.checkedIn, 0))} sub="scanned at the door (Eventbrite + own)" />
        ) : (
          <Stat
            label="Last 7 days"
            value={`${n(t.last7)} tickets`}
            sub={`${change(t.last7, t.prev7)} · ${eur(spend.spend7)} ad spend`}
          />
        )}
      </section>

      {!finished && (
        <p className="text-xs text-zinc-500">
          Forecast: {t.forecast === null ? "appears once tickets are selling" : `about ${n(t.forecast)} tickets by show day`}
          {salesDays < 28 && " · rough until there are 4 weeks of sales"}
          {spend.budget > 0 && ` · ads running at ${eur(spend.budget)}/day`}
        </p>
      )}

      <Section title={finished ? "Tickets and ad spend per day" : "Tickets and ad spend per day (last 6 weeks)"}>
        <DailyChart points={recent} />
      </Section>

      <Section title="Shows">
        <Table head={["Show", "Venue", "Tickets via", "Sold", "", "Last 7 days", "Ad spend", "Per ticket", finished ? "Checked in" : "Forecast"]}>
          {shows.map((s) => (
            <tr key={s.id} className="hover:bg-white/[0.02]">
              <td className="whitespace-nowrap">
                <Link href={`/tours/${tour.slug}/shows/${s.slug}`} className="font-medium hover:underline">
                  {s.city}
                </Link>
                <span className="ml-2 text-xs text-zinc-500">{showDate(s.date)}</span>
              </td>
              <td className="text-zinc-400">{s.venue}</td>
              <td className="text-zinc-400">{TICKETING_LABEL[s.ticketing] ?? s.ticketing}</td>
              <td>
                {n(s.sold)}
                {s.capacity ? <span className="text-zinc-500"> / {n(s.capacity)}</span> : null}
              </td>
              <td><Bar value={s.sold} max={s.capacity} /></td>
              <td>{finished ? "—" : n(s.last7)}</td>
              <td>{eur(s.adSpend)}</td>
              <td>{s.sold > 0 ? eur2(s.adSpend / s.sold) : "—"}</td>
              <td>
                {finished ? (
                  s.ticketing === "venue" ? "—" : n(s.checkedIn)
                ) : (
                  <span className="inline-flex items-center gap-2">
                    {s.forecast === null ? "—" : n(s.forecast)} <Dot status={s.outlook} />
                  </span>
                )}
              </td>
            </tr>
          ))}
        </Table>
      </Section>
    </div>
  );
}
