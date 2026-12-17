import Link from "next/link";
import DataFreshness from "@/components/DataFreshness";
import FansTabs from "./FansTabs";
import { Pill, Section, Stat, Table } from "@/components/mc/ui";
import { getLastUpdated } from "@/lib/data-sync";
import { fanFacets, listFans, readFilters, RING_LEADER_MIN_TICKETS, segmentCounts, SEGMENTS, type FanFilters } from "@/lib/fans";
import { dateTime, n } from "@/lib/format";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const PAGE = 100;

function href(filters: FanFilters, change: Partial<FanFilters> & { page?: number }) {
  const next = { ...filters, ...change };
  const params = new URLSearchParams();
  if (next.segment !== "all") params.set("segment", next.segment);
  if (next.q) params.set("q", next.q);
  if (next.country) params.set("country", next.country);
  if (next.city) params.set("city", next.city);
  if (next.sort !== "score") params.set("sort", next.sort);
  if (change.page && change.page > 1) params.set("page", String(change.page));
  const query = params.toString();
  return query ? `/fans?${query}` : "/fans";
}

export default async function FansPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const filters = readFilters(params);
  const page = Math.max(1, Number(params.page) || 1);
  const [{ rows, total }, counts, facets, lastUpdated] = await Promise.all([
    listFans(filters, PAGE, (page - 1) * PAGE),
    segmentCounts(),
    fanFacets(),
    getLastUpdated(),
  ]);
  const exportQuery = href(filters, {}).replace("/fans", "");

  return (
    <div className="mx-auto max-w-6xl space-y-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Fans</h1>
          <p className="mt-1 text-sm text-zinc-400">Everyone on the email list or who bought, registered, voted or came to a show — one row per email.</p>
        </div>
        <DataFreshness lastUpdated={lastUpdated?.toISOString() ?? null} />
      </header>
      <FansTabs />

      <section className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Fans" value={n(counts.all)} />
        <Stat label="Came to a show" value={n(counts.checkin)} sub={`${n(counts.ticket)} bought a ticket`} />
        <Stat label="Bought merch" value={n(counts.merch)} sub={`${n(counts.superfans)} also bought a ticket`} />
        <Stat label="Part 2 registered" value={n(counts.p2reg)} sub={`${n(counts.p2reg_noticket)} without a ticket yet`} />
      </section>

      <Section title="Groups">
        <div className="flex flex-wrap gap-2">
          {Object.entries(SEGMENTS).map(([key, seg]) => (
            <Link
              key={key}
              href={href(filters, { segment: key })}
              title={seg.hint}
              className={`rounded-lg border px-3 py-1.5 text-xs ${filters.segment === key ? "border-white/40 bg-[#1f1f22] text-white" : "border-[#333] text-zinc-400 hover:text-white"}`}
            >
              {seg.label} <span className="text-zinc-500">{n(counts[key])}</span>
            </Link>
          ))}
        </div>
        <p className="text-xs text-zinc-500">{SEGMENTS[filters.segment].hint}</p>
      </Section>

      <form className="flex flex-wrap items-end gap-2 text-sm">
        {filters.segment !== "all" && <input type="hidden" name="segment" value={filters.segment} />}
        <input name="q" defaultValue={filters.q} placeholder="Search name or email" className="w-64 rounded-lg border border-[#333] bg-[#111] px-3 py-2 outline-none focus:border-white/40" />
        <select name="country" defaultValue={filters.country} className="rounded-lg border border-[#333] bg-[#111] px-3 py-2">
          <option value="">All countries</option>
          {facets.countries.map((c) => (
            <option key={c.value} value={c.value}>{c.value} ({n(c.n)})</option>
          ))}
        </select>
        <select name="city" defaultValue={filters.city} className="rounded-lg border border-[#333] bg-[#111] px-3 py-2">
          <option value="">All cities</option>
          {facets.cities.map((c) => (
            <option key={c.value} value={c.value}>{c.value} ({n(c.n)})</option>
          ))}
        </select>
        <select name="sort" defaultValue={filters.sort} className="rounded-lg border border-[#333] bg-[#111] px-3 py-2">
          <option value="score">Most engaged</option>
          <option value="recent">Most recent activity</option>
          <option value="new">Newest fans</option>
        </select>
        <button className="rounded-lg border border-[#333] px-3 py-2 text-zinc-300 hover:text-white">Apply</button>
        <a href={`/fans/export${exportQuery}`} className="ml-auto rounded-lg border border-[#333] px-3 py-2 text-zinc-300 hover:text-white">
          Download {n(total)} as CSV
        </a>
      </form>

      <Table head={["Fan", "Where", "Engagement", "Ticket orders", "Shows", "Merch", "Sign-ups", "Last seen"]} empty={rows.length ? undefined : "No fans match."}>
        {rows.map((f) => (
          <tr key={f.id} className="hover:bg-white/[0.02]">
            <td>
              <Link href={`/fans/${f.id}`} className="hover:underline">{f.name ?? f.email}</Link>
              {f.biggestOrder >= RING_LEADER_MIN_TICKETS && (
                <span className="ml-2 align-middle"><Pill tone="planned">Ring leader · {f.biggestOrder}</Pill></span>
              )}
              {f.name && <div className="text-xs text-zinc-500">{f.email}</div>}
            </td>
            <td className="text-zinc-400">{[f.city, f.country].filter(Boolean).join(", ") || "—"}</td>
            <td>{Math.round(f.score)}</td>
            <td>{f.tickets || ""}</td>
            <td>{f.checkIns || ""}</td>
            <td>{f.merch || ""}</td>
            <td>{f.signups || ""}</td>
            <td className="whitespace-nowrap text-zinc-400">{dateTime(f.lastSeenAt)}</td>
          </tr>
        ))}
      </Table>

      <div className="flex items-center justify-between text-xs text-zinc-500">
        <span>
          {n(total)} fans · page {page} of {Math.max(1, Math.ceil(total / PAGE))}
        </span>
        <span className="flex gap-3">
          {page > 1 && <Link href={href(filters, { page: page - 1 })} className="hover:text-white">← Previous</Link>}
          {page * PAGE < total && <Link href={href(filters, { page: page + 1 })} className="hover:text-white">Next →</Link>}
        </span>
      </div>
      <p className="text-xs text-zinc-500">
        Engagement: show check-in 30, ticket order 20, merch order 15, registration 5, tour vote 3, email sign-up 1 — older actions count for less (about half after 8 months).
      </p>
    </div>
  );
}
