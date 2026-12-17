import Link from "next/link";
import { notFound } from "next/navigation";
import DailyChart from "@/components/mc/DailyChart";
import { Section, Stat, Table } from "@/components/mc/ui";
import { dateTime, eur, eur2, n, pct, showDate } from "@/lib/format";
import { getDaily, getShowExtras, getTour, getTourShows } from "@/lib/tours";

export const dynamic = "force-dynamic";

export default async function ShowPage({ params }: { params: Promise<{ tour: string; show: string }> }) {
  const { tour: tourSlug, show: showSlug } = await params;
  const tour = await getTour(tourSlug);
  if (!tour) notFound();
  const shows = await getTourShows(tour);
  const show = shows.find((s) => s.slug === showSlug);
  if (!show) notFound();

  const [daily, extras] = await Promise.all([getDaily(tour, show.id), getShowExtras(tour, show)]);
  const past = show.daysToShow === 0;
  const breakEven =
    show.ticketPrice && show.ticketPrice > 0
      ? Math.ceil((show.venueHire + show.production + show.travel + show.adSpend) / show.ticketPrice)
      : null;
  const clicks = extras.adSets.reduce((s, a) => s + a.linkClicks, 0);
  const budget = extras.adSets.reduce((s, a) => s + (a.budget ?? 0), 0);

  return (
    <div className="space-y-8">
      <div className="space-y-1">
        <Link href={`/tours/${tour.slug}`} className="text-xs text-zinc-500 hover:text-white">
          ← All shows
        </Link>
        <h2 className="text-xl font-semibold">
          {show.city} <span className="font-normal text-zinc-400">· {show.venue} · {showDate(show.date, true)}</span>
        </h2>
        <p className="text-xs text-zinc-500">
          {show.ticketing === "own" ? "Tickets on mattnash.com" : show.ticketing === "eventbrite" ? "Tickets on Eventbrite (copied and kept)" : "Venue sells the tickets — counts entered by hand"}
          {!past && ` · ${show.daysToShow} days to go`}
        </p>
      </div>

      <section className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Sold" value={`${n(show.sold)}${show.capacity ? ` / ${n(show.capacity)}` : ""}`} sub={`${pct(show.capacity ? show.sold / show.capacity : null)} of capacity · ${eur(show.revenue)}`} />
        <Stat
          label={past ? "Checked in" : "This week"}
          value={past ? n(show.checkedIn) : n(show.last7)}
          sub={past ? `${pct(show.sold ? show.checkedIn / show.sold : null)} of tickets scanned` : `week before: ${n(show.prev7)}`}
        />
        <Stat
          label="On-sale ad spend"
          value={eur(show.onSaleSpend)}
          sub={`${eur2(show.soldSinceOnSale > 0 ? show.onSaleSpend / show.soldSinceOnSale : null)} per ticket (${n(show.soldSinceOnSale)} sold since on-sale)${budget > 0 ? ` · ${eur(budget)}/day now` : ""}`}
        />
        <Stat
          label={past ? "Break-even tickets" : "Forecast"}
          value={past ? n(breakEven) : show.forecast === null ? "—" : n(show.forecast)}
          sub={past ? "venue + production + travel + ads" : `break-even at ${n(breakEven)} tickets`}
        />
      </section>

      <Section title="Tickets and on-sale ad spend per day">
        <DailyChart points={daily} spendLabel="On-sale ad spend" weekOneFrom={tour.onSaleStart} />
      </Section>

      {extras.tiers.length > 0 && (
        <Section title="Tiers">
          <Table head={["Tier", "Price", "Sold", "Revenue", "Checked in"]}>
            {extras.tiers.map((tier) => (
              <tr key={`${tier.tier}-${tier.price}`}>
                <td>{tier.tier ?? "—"}</td>
                <td>{eur2(tier.price)}</td>
                <td>{n(tier.sold)}</td>
                <td>{eur(tier.price * tier.sold)}</td>
                <td>{n(tier.checkedIn)}</td>
              </tr>
            ))}
          </Table>
        </Section>
      )}

      <Section title={`On-sale ads · ${n(clicks)} link clicks`}>
        <Table head={["Ad set", "Campaign", "Spend", "Last 7 days", "Budget now", "Link clicks", "Cost / click"]} empty={extras.adSets.length ? undefined : "No on-sale ad sets linked to this show yet."}>
          {extras.adSets.map((a) => (
            <tr key={a.adSetId}>
              <td className="max-w-[260px] truncate" title={a.adSetId}>{a.name ?? a.adSetId}</td>
              <td className="text-zinc-400">{a.campaign}</td>
              <td>{eur(a.spend)}</td>
              <td>{eur(a.spend7)}</td>
              <td>{a.budget ? `${eur(a.budget)}/day` : "—"}</td>
              <td>{n(a.linkClicks)}</td>
              <td>{a.linkClicks ? eur2(a.spend / a.linkClicks) : "—"}</td>
            </tr>
          ))}
        </Table>
      </Section>

      <Section title="Pages">
        <Table head={["Page", "Campaign", "Type", "Sign-ups"]} empty={extras.pages.length ? undefined : "No pages linked to this show yet."}>
          {extras.pages.map((p) => (
            <tr key={`${p.campaign}-${p.pageSlug}`}>
              <td className="font-mono text-xs">{p.pageSlug}</td>
              <td className="text-zinc-400">{p.campaign}</td>
              <td className="text-zinc-400">{p.kind === "form" ? "Sign-up form" : p.kind === "bridge" ? "Bridge page" : p.kind}</td>
              <td>{p.kind === "form" ? n(p.signups) : "—"}</td>
            </tr>
          ))}
        </Table>
      </Section>

      {extras.scans.length > 0 && (
        <Section title="Latest door scans">
          <Table head={["When", "Result", "Ticket", "Name"]}>
            {extras.scans.map((s, i) => (
              <tr key={i}>
                <td>{dateTime(s.at)}</td>
                <td>{s.result}</td>
                <td className="font-mono text-xs">{s.code}</td>
                <td>{s.name ?? "—"}</td>
              </tr>
            ))}
          </Table>
        </Section>
      )}

      <Section title={`Buyers · ${n(extras.buyers.length)} orders`}>
        <Table
          head={["Name", "Email", "Order", "Tickets", "Paid", "Bought", "Checked in"]}
          empty={extras.buyers.length ? undefined : show.ticketing === "venue" ? "The venue keeps the buyer list for this show." : "No orders yet."}
        >
          {extras.buyers.map((b) => (
            <tr key={b.ref}>
              <td>{b.name ?? "—"}</td>
              <td className="text-zinc-400">{b.email ?? "—"}</td>
              <td className="text-zinc-500">{b.ref}</td>
              <td>{n(b.tickets)}</td>
              <td>{eur2(b.amount)}</td>
              <td>{dateTime(b.at)}</td>
              <td>{n(b.checkedIn)}</td>
            </tr>
          ))}
        </Table>
      </Section>
    </div>
  );
}
