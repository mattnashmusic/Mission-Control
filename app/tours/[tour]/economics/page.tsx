import { notFound } from "next/navigation";
import { saveShowEconomics, saveTourTargets } from "@/app/actions/tours";
import { Section, Stat, Table } from "@/components/mc/ui";
import { eur, eur2, n } from "@/lib/format";
import { getTour, getTourAdSpend, getTourShows } from "@/lib/tours";

export const dynamic = "force-dynamic";

const input = "w-24 rounded-md border border-[#333] bg-[#0b0b0b] px-2 py-1 text-right text-sm outline-none focus:border-white/40";

export default async function TourEconomics({ params }: { params: Promise<{ tour: string }> }) {
  const { tour: slug } = await params;
  const tour = await getTour(slug);
  if (!tour) notFound();
  const [shows, spend] = await Promise.all([getTourShows(tour), getTourAdSpend(tour)]);

  const rows = shows.map((s) => {
    const costs = s.venueHire + s.production + s.travel;
    const price = s.sold > 0 ? s.revenue / s.sold : s.ticketPrice;
    const totalCost = costs + s.adSpend;
    return { ...s, price, totalCost, profit: s.revenue - totalCost, breakEven: price ? Math.ceil(totalCost / price) : null };
  });
  const showAds = rows.reduce((a, r) => a + r.adSpend, 0);
  const otherAds = Math.max(0, spend.spend - showAds);
  const revenue = rows.reduce((a, r) => a + r.revenue, 0);
  const costs = rows.reduce((a, r) => a + r.totalCost, 0) + otherAds;
  const missingCosts = rows.filter((r) => r.venueHire + r.production + r.travel === 0).length;

  return (
    <div className="space-y-8">
      <section className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Ticket revenue" value={eur(revenue)} />
        <Stat label="Total costs" value={eur(costs)} sub="venue, production, travel, ads" />
        <Stat label="Tour profit" value={eur(revenue - costs)} sub="before merch sold at shows" tone={revenue - costs >= 0 ? "good" : "bad"} />
        <Stat
          label="Ad budget"
          value={tour.plannedAdBudget ? `${eur(spend.spend)} / ${eur(tour.plannedAdBudget)}` : eur(spend.spend)}
          sub={tour.plannedAdBudget ? `${Math.round((spend.spend / tour.plannedAdBudget) * 100)}% of planned spent` : "no planned budget set"}
        />
      </section>

      {missingCosts > 0 && (
        <p className="text-xs text-amber-300">
          {missingCosts} {missingCosts === 1 ? "show has" : "shows have"} no costs entered yet — fill them in below so profit and break-even are right.
        </p>
      )}

      <Section title="Per show">
        <Table head={["Show", "Sold", "Avg price", "Revenue", "Venue hire", "Production", "Travel", "Ads", "Break-even", "Profit"]}>
          {rows.map((r) => (
            <tr key={r.id}>
              <td>{r.city}</td>
              <td>{n(r.sold)}{r.capacity ? <span className="text-zinc-500"> / {n(r.capacity)}</span> : null}</td>
              <td>{eur2(r.price)}</td>
              <td>{eur(r.revenue)}</td>
              <td>{eur(r.venueHire)}</td>
              <td>{eur(r.production)}</td>
              <td>{eur(r.travel)}</td>
              <td>{eur(r.adSpend)}</td>
              <td className={r.breakEven !== null && r.sold >= r.breakEven ? "text-emerald-300" : ""}>{n(r.breakEven)}</td>
              <td className={r.profit >= 0 ? "text-emerald-300" : "text-red-300"}>{eur(r.profit)}</td>
            </tr>
          ))}
          {otherAds > 0 && (
            <tr>
              <td className="text-zinc-400">Ads not tied to a show</td>
              <td /><td /><td /><td /><td /><td />
              <td>{eur(otherAds)}</td>
              <td />
              <td className="text-red-300">{eur(-otherAds)}</td>
            </tr>
          )}
        </Table>
      </Section>

      <Section title="Edit costs and targets">
        <form action={saveTourTargets} className="flex flex-wrap items-end gap-4 rounded-xl border border-[#222] bg-[#111] p-4 text-sm">
          <input type="hidden" name="tourId" value={tour.id} />
          <input type="hidden" name="tourSlug" value={tour.slug} />
          <label className="space-y-1">
            <div className="text-xs text-zinc-500">Planned ad budget (€)</div>
            <input name="plannedAdBudget" defaultValue={tour.plannedAdBudget ?? ""} className={input} />
          </label>
          <label className="space-y-1">
            <div className="text-xs text-zinc-500">Target cost per ticket (€)</div>
            <input name="blendedCptTarget" defaultValue={tour.blendedCptTarget ?? ""} className={input} />
          </label>
          <button className="rounded-md border border-[#333] px-3 py-1.5 text-zinc-300 hover:text-white">Save</button>
        </form>

        <div className="space-y-2">
          {rows.map((r) => (
            <form key={r.id} action={saveShowEconomics} className="flex flex-wrap items-end gap-3 rounded-xl border border-[#222] bg-[#111] p-3 text-sm">
              <input type="hidden" name="showId" value={r.id} />
              <input type="hidden" name="tourSlug" value={tour.slug} />
              <div className="w-28 pb-1.5 font-medium">{r.city}</div>
              {(
                [
                  ["capacity", "Capacity", r.capacity],
                  ["ticketPrice", "Ticket price", r.ticketPrice],
                  ["venueHire", "Venue hire", r.venueHire],
                  ["production", "Production", r.production],
                  ["travel", "Travel", r.travel],
                ] as const
              ).map(([name, label, value]) => (
                <label key={name} className="space-y-1">
                  <div className="text-xs text-zinc-500">{label}</div>
                  <input name={name} defaultValue={value ?? ""} className={input} />
                </label>
              ))}
              <button className="rounded-md border border-[#333] px-3 py-1.5 text-zinc-300 hover:text-white">Save</button>
            </form>
          ))}
        </div>
      </Section>
    </div>
  );
}
