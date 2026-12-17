import { notFound } from "next/navigation";
import DailyChart from "@/components/mc/DailyChart";
import { Section, Stat } from "@/components/mc/ui";
import { eur, eur2, n, pct, showDate } from "@/lib/format";
import { getDaily, getDailyByShow, getTour, getTourAdSpend, getTourShows, totals } from "@/lib/tours";
import ShowsTable from "./ShowsTable";

export const dynamic = "force-dynamic";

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
  const byShow = await getDailyByShow(tour, recent[0]?.date ?? tour.startDate);

  // Cost per ticket: Meta on-sale spend ÷ tickets sold since the on-sale campaign started.
  const onSaleSince = tour.onSaleStart ? showDate(tour.onSaleStart).replace(/^\w+ /, "") : null;
  const cpt = t.soldSinceOnSale > 0 ? spend.onSaleSpend / t.soldSinceOnSale : null;
  const checkedIn = shows.reduce((s, x) => s + x.checkedIn, 0);

  return (
    <div className="space-y-8">
      <section className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        <Stat
          label="Tickets sold"
          value={n(t.sold)}
          sub={
            finished
              ? `${n(checkedIn)} checked in at the door`
              : `${shows.length} shows${own ? `, ${own} on mattnash.com` : ""}`
          }
        />
        <Stat
          label="% of tour sold"
          value={pct(t.capacity ? t.sold / t.capacity : null)}
          sub={`${n(t.sold)} of ${n(t.capacity)} capacity`}
        />
        <Stat label="Ticket revenue" value={eur(t.revenue)} sub="face value, no booking fees" />
        <Stat
          label="Ad spend"
          value={eur(spend.onSaleSpend)}
          sub={
            onSaleSince
              ? `Meta on-sale campaign · ${eur(spend.onSaleSpend7)} last 7 days${!finished && spend.onSaleBudget > 0 ? ` · ${eur(spend.onSaleBudget)}/day now` : ""}`
              : "no on-sale campaign linked yet"
          }
        />
        <Stat
          label="Cost per ticket"
          value={eur2(cpt)}
          sub={
            onSaleSince
              ? `${eur(spend.onSaleSpend)} ÷ ${n(t.soldSinceOnSale)} tickets since ${onSaleSince}${tour.blendedCptTarget ? ` · target ${eur2(tour.blendedCptTarget)}` : ""}`
              : "starts when the on-sale campaign runs"
          }
          tone={cpt && tour.blendedCptTarget ? (cpt <= tour.blendedCptTarget ? "good" : "warn") : undefined}
        />
      </section>

      {!finished && (
        <p className="text-xs text-zinc-500">
          Forecast: {t.forecast === null ? "appears once tickets are selling" : `about ${n(t.forecast)} tickets by show day`}
          {salesDays < 28 && " · rough until there are 4 weeks of sales"}
          {" · "}registration ad spend is kept out of this page (see Campaigns)
        </p>
      )}

      <Section title={finished ? "Tickets and on-sale ad spend per day" : "Tickets and on-sale ad spend per day (last 6 weeks)"}>
        <DailyChart points={recent} spendLabel="On-sale ad spend" weekOneFrom={tour.onSaleStart} />
      </Section>

      <Section title="Shows">
        <ShowsTable tourSlug={tour.slug} shows={shows} daily={byShow} finished={finished} onSaleStart={tour.onSaleStart} />
      </Section>
    </div>
  );
}
