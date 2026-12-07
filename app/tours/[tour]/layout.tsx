import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import DataFreshness from "@/components/DataFreshness";
import { Pill } from "@/components/mc/ui";
import { getLastUpdated } from "@/lib/data-sync";
import { showDate } from "@/lib/format";
import { listTours } from "@/lib/tours";
import TourTabs from "./TourTabs";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export default async function TourLayout({ children, params }: { children: ReactNode; params: Promise<{ tour: string }> }) {
  const { tour: slug } = await params;
  const [tours, lastUpdated] = await Promise.all([listTours(), getLastUpdated()]);
  const tour = tours.find((t) => t.slug === slug);
  if (!tour) notFound();

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <header className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2">
            {tours.map((t) => (
              <Link
                key={t.slug}
                href={`/tours/${t.slug}`}
                className={`rounded-lg border px-3 py-1.5 text-xs ${t.slug === slug ? "border-white/40 bg-[#1f1f22] text-white" : "border-[#333] text-zinc-400 hover:text-white"}`}
              >
                {t.name}
              </Link>
            ))}
          </div>
          <DataFreshness lastUpdated={lastUpdated?.toISOString() ?? null} />
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-bold">{tour.name}</h1>
          <Pill tone={tour.status === "finished" ? "ended" : tour.status === "upcoming" ? "planned" : "live"}>
            {tour.status === "finished" ? "Finished" : tour.status === "upcoming" ? "Upcoming" : tour.status}
          </Pill>
          <span className="text-sm text-zinc-500">
            {showDate(tour.startDate)} – {showDate(tour.endDate, true)}
          </span>
        </div>
        <TourTabs slug={tour.slug} />
      </header>
      {children}
    </div>
  );
}
