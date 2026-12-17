"use client";

import Link from "next/link";
import { Fragment, useState } from "react";
import DailyChart from "@/components/mc/DailyChart";
import { Dot, Table } from "@/components/mc/ui";
import { eur, eur2, n, pct, showDate } from "@/lib/format";
import type { DailyPoint, ShowRow } from "@/lib/tours";

const TICKETING_LABEL: Record<string, string> = { own: "mattnash.com", eventbrite: "Eventbrite", venue: "Venue" };

function Detail({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-lg border border-[#222] bg-[#0c0c0c] px-3 py-2">
      <div className="text-[11px] text-zinc-500">{label}</div>
      <div className="text-base font-semibold tabular-nums">{value}</div>
      {sub && <div className="text-[11px] text-zinc-500">{sub}</div>}
    </div>
  );
}

export default function ShowsTable({
  tourSlug,
  shows,
  daily,
  finished,
  onSaleStart,
}: {
  tourSlug: string;
  shows: ShowRow[];
  daily: Record<string, DailyPoint[]>;
  finished: boolean;
  onSaleStart: string | null;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const since = onSaleStart ? `since ${showDate(onSaleStart).replace(/^\w+ /, "")}` : "since on-sale";

  const total = {
    sold: shows.reduce((s, x) => s + x.sold, 0),
    capacity: shows.reduce((s, x) => s + (x.capacity ?? 0), 0),
    last7: shows.reduce((s, x) => s + x.last7, 0),
    sinceOnSale: shows.reduce((s, x) => s + x.soldSinceOnSale, 0),
    spend: shows.reduce((s, x) => s + x.onSaleSpend, 0),
    checkedIn: shows.reduce((s, x) => s + x.checkedIn, 0),
    forecast: shows.some((x) => x.forecast !== null) ? shows.reduce((s, x) => s + (x.forecast ?? x.sold), 0) : null,
  };
  const colCount = 10;

  return (
    <Table
      head={[
        "Show",
        "Venue",
        "Tickets via",
        "Sold",
        "% sold",
        "Last 7 days",
        `Sold ${since}`,
        "On-sale spend",
        "Per ticket",
        finished ? "Checked in" : "Forecast",
      ]}
    >
      {shows.map((s) => {
        const isOpen = open === s.id;
        const cpt = s.soldSinceOnSale > 0 ? s.onSaleSpend / s.soldSinceOnSale : null;
        return (
          <Fragment key={s.id}>
            <tr
              className={`cursor-pointer select-none hover:bg-white/[0.03] ${isOpen ? "bg-white/[0.03]" : ""}`}
              onClick={() => setOpen(isOpen ? null : s.id)}
              aria-expanded={isOpen}
            >
              <td className="whitespace-nowrap">
                <span className={`mr-2 inline-block text-zinc-500 transition-transform ${isOpen ? "rotate-90" : ""}`}>›</span>
                <span className="font-medium">{s.city}</span>
                <span className="ml-2 text-xs text-zinc-500">{showDate(s.date)}</span>
              </td>
              <td className="text-zinc-400">{s.venue}</td>
              <td className="text-zinc-400">{TICKETING_LABEL[s.ticketing] ?? s.ticketing}</td>
              <td>
                {n(s.sold)}
                {s.capacity ? <span className="text-zinc-500"> / {n(s.capacity)}</span> : null}
              </td>
              <td>{pct(s.capacity ? s.sold / s.capacity : null)}</td>
              <td>{finished ? "—" : n(s.last7)}</td>
              <td>{n(s.soldSinceOnSale)}</td>
              <td>{eur(s.onSaleSpend)}</td>
              <td>{eur2(cpt)}</td>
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
            {isOpen && (
              <tr className="bg-white/[0.015]">
                <td colSpan={colCount} className="!text-left">
                  <div className="space-y-3 py-1">
                    <div className="grid grid-cols-2 gap-2 md:grid-cols-6">
                      <Detail
                        label="Sold"
                        value={`${n(s.sold)}${s.capacity ? ` / ${n(s.capacity)}` : ""}`}
                        sub={`${pct(s.capacity ? s.sold / s.capacity : null)} of capacity`}
                      />
                      <Detail label="Last 7 days" value={n(s.last7)} sub={`week before: ${n(s.prev7)}`} />
                      <Detail label={`Sold ${since}`} value={n(s.soldSinceOnSale)} sub={`${n(s.sold - s.soldSinceOnSale)} before on-sale`} />
                      <Detail label="On-sale spend" value={eur(s.onSaleSpend)} sub={`${eur(s.onSaleSpend7)} last 7 days`} />
                      <Detail label="Per ticket" value={eur2(cpt)} sub={`on-sale spend ÷ tickets ${since}`} />
                      <Detail
                        label={finished ? "Checked in" : "Forecast"}
                        value={finished ? n(s.checkedIn) : s.forecast === null ? "—" : n(s.forecast)}
                        sub={finished ? undefined : `${s.daysToShow} days to go`}
                      />
                    </div>
                    <DailyChart points={daily[s.id] ?? []} height={130} spendLabel="On-sale ad spend" weekOneFrom={onSaleStart} />
                    <div className="flex flex-wrap gap-4 text-xs">
                      <Link href={`/tours/${tourSlug}/shows/${s.slug}`} className="text-zinc-300 hover:text-white hover:underline">
                        Open full show page (ad sets, buyers, scans) →
                      </Link>
                      {s.revenue > 0 && <span className="text-zinc-500">Revenue {eur(s.revenue)}</span>}
                    </div>
                  </div>
                </td>
              </tr>
            )}
          </Fragment>
        );
      })}
      <tr className="font-semibold">
        <td>Total</td>
        <td />
        <td />
        <td>
          {n(total.sold)}
          {total.capacity ? <span className="font-normal text-zinc-500"> / {n(total.capacity)}</span> : null}
        </td>
        <td>{pct(total.capacity ? total.sold / total.capacity : null)}</td>
        <td>{finished ? "—" : n(total.last7)}</td>
        <td>{n(total.sinceOnSale)}</td>
        <td>{eur(total.spend)}</td>
        <td>{eur2(total.sinceOnSale > 0 ? total.spend / total.sinceOnSale : null)}</td>
        <td>{finished ? n(total.checkedIn) : total.forecast === null ? "—" : n(total.forecast)}</td>
      </tr>
    </Table>
  );
}
