import { notFound } from "next/navigation";
import { Bar, Section, Table } from "@/components/mc/ui";
import { n, pct, showDate } from "@/lib/format";
import { getTour, getTourShows } from "@/lib/tours";

export const dynamic = "force-dynamic";

export default async function TourDoor({ params }: { params: Promise<{ tour: string }> }) {
  const { tour: slug } = await params;
  const tour = await getTour(slug);
  if (!tour) notFound();
  const shows = (await getTourShows(tour)).filter((s) => s.ticketing !== "venue");

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#222] bg-[#111] p-4 text-sm">
        <div>
          <div className="font-medium">Door scanner</div>
          <div className="text-xs text-zinc-500">Opens on the iPad with its own PIN. It can&apos;t reach the rest of Mission Control.</div>
        </div>
        <a href="/door.html" target="_blank" className="rounded-lg border border-[#333] px-3 py-2 text-zinc-300 hover:text-white">
          Open scanner ↗
        </a>
      </div>

      <Section title="Check-ins per show">
        <Table head={["Show", "Sold", "Checked in", "", "No-shows"]}>
          {shows.map((s) => (
            <tr key={s.id}>
              <td>
                {s.city} <span className="text-xs text-zinc-500">{showDate(s.date)}</span>
              </td>
              <td>{n(s.sold)}</td>
              <td>
                {n(s.checkedIn)} <span className="text-zinc-500">({pct(s.sold ? s.checkedIn / s.sold : null)})</span>
              </td>
              <td><Bar value={s.checkedIn} max={s.sold} /></td>
              <td>{s.daysToShow === 0 ? n(Math.max(0, s.sold - s.checkedIn)) : "—"}</td>
            </tr>
          ))}
        </Table>
      </Section>
    </div>
  );
}
