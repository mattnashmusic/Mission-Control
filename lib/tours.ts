import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { addDays, amsterdamToday } from "@/lib/format";
import {
  calculateDaysUntilShow,
  calculateForecastTickets,
  calculateOutlook,
  calculateShowWeeklyMomentum,
  type OutlookStatus,
} from "@/lib/tour-outlook";

// Everything the Tours area shows comes from Mission Control's own tables
// (filled by lib/data-sync.ts), never from Meta/Eventbrite while the page loads.

export type TourSummary = {
  id: string;
  slug: string;
  name: string;
  status: string;
  startDate: string;
  endDate: string;
  plannedAdBudget: number | null;
  blendedCptTarget: number | null;
  // First day of the tour's on-sale (tickets) campaign: its start date, else its first day of spend.
  onSaleStart: string | null;
};

export type ShowRow = {
  id: string;
  slug: string;
  date: string;
  city: string;
  country: string;
  venue: string;
  capacity: number | null;
  ticketPrice: number | null;
  ticketing: "own" | "eventbrite" | "venue" | string;
  ticketingEventId: string | null;
  bridgePageSlug: string | null;
  venueHire: number;
  production: number;
  travel: number;
  sold: number;
  revenue: number;
  last7: number;
  prev7: number;
  adSpend: number;
  adSpend7: number;
  // On-sale (tickets) campaign only, and the tickets sold since it started.
  onSaleSpend: number;
  onSaleSpend7: number;
  soldSinceOnSale: number;
  checkedIn: number;
  forecast: number | null;
  outlook: OutlookStatus;
  daysToShow: number;
};

export type DailyPoint = { date: string; tickets: number; revenue: number; spend: number };

export async function listTours(): Promise<TourSummary[]> {
  const rows = await prisma.$queryRaw<TourSummary[]>`
    select id, slug, name, status,
           to_char("startDate", 'YYYY-MM-DD') as "startDate", to_char("endDate", 'YYYY-MM-DD') as "endDate",
           "plannedAdBudget", "blendedCptTarget",
           (select to_char(min(coalesce(c."startDate"::date,
                     (select min(md.date) from "MetaAdSetDaily" md join "CampaignAdSet" a on a."adSetId" = md."adSetId"
                      where a."campaignId" = c.id and md.spend > 0))), 'YYYY-MM-DD')
            from "Campaign" c where c."tourId" = t.id and c.type = 'tickets') as "onSaleStart"
    from "Tour" t order by "startDate" desc`;
  return rows;
}

export async function getTour(slug: string) {
  return (await listTours()).find((tour) => tour.slug === slug) ?? null;
}

// The tour you most likely want: the next upcoming one, else the most recent.
export async function defaultTourSlug() {
  const tours = await listTours();
  const today = amsterdamToday();
  const upcoming = tours.filter((t) => t.endDate >= today).sort((a, b) => a.startDate.localeCompare(b.startDate));
  return (upcoming[0] ?? tours[0])?.slug ?? null;
}

// Ad sets that belong to a tour (through its campaigns), optionally for one show.
// onSaleOnly keeps just the on-sale (tickets) campaign, leaving out registrations and other sign-up spend.
const tourAdSets = (tourId: string, showId?: string, onSaleOnly = false) => Prisma.sql`
  select distinct a."adSetId" from "CampaignAdSet" a join "Campaign" c on c.id = a."campaignId"
  where c."tourId" = ${tourId} ${showId ? Prisma.sql`and a."showId" = ${showId}` : Prisma.empty}
  ${onSaleOnly ? Prisma.sql`and c.type = 'tickets'` : Prisma.empty}`;

export async function getTourShows(tour: TourSummary): Promise<ShowRow[]> {
  const today = amsterdamToday();
  const weekAgo = addDays(today, -7);
  const twoWeeksAgo = addDays(today, -14);

  const onSaleStart = tour.onSaleStart;
  const rows = await prisma.$queryRaw<Omit<ShowRow, "forecast" | "outlook" | "daysToShow">[]>`
    select ts.id, ts.slug, to_char(ts.date, 'YYYY-MM-DD') as date, ts.city, ts.country, ts.venue, ts.capacity,
           ts."ticketPrice", ts.ticketing, ts."ticketingEventId", ts."bridgePageSlug",
           ts."venueHire", ts.production, ts.travel,
           coalesce(s.sold, 0)::int as sold, coalesce(s.revenue, 0)::float as revenue,
           coalesce(s.last7, 0)::int as last7, coalesce(s.prev7, 0)::int as prev7,
           coalesce(m.spend, 0)::float as "adSpend", coalesce(m.spend7, 0)::float as "adSpend7",
           coalesce(m.os, 0)::float as "onSaleSpend", coalesce(m.os7, 0)::float as "onSaleSpend7",
           coalesce(s.since, 0)::int as "soldSinceOnSale",
           (coalesce(own.checked_in, 0) + coalesce(eb.checked_in, 0))::int as "checkedIn"
    from "TourShow" ts
    left join lateral (
      select sum(d.tickets) as sold, sum(d.revenue) as revenue,
             sum(d.tickets) filter (where d.date > ${weekAgo}::date) as last7,
             sum(d.tickets) filter (where d.date > ${twoWeeksAgo}::date and d.date <= ${weekAgo}::date) as prev7,
             sum(d.tickets) filter (where d.date >= ${onSaleStart}::date) as since
      from "ShowDailySales" d where d."showId" = ts.id
    ) s on true
    left join lateral (
      select sum(md.spend) as spend, sum(md.spend) filter (where md.date > ${weekAgo}::date) as spend7,
             sum(md.spend) filter (where md."adSetId" in (
               select a."adSetId" from "CampaignAdSet" a join "Campaign" c on c.id = a."campaignId"
               where c."tourId" = ts."tourId" and a."showId" = ts.id and c.type = 'tickets')) as os,
             sum(md.spend) filter (where md.date > ${weekAgo}::date and md."adSetId" in (
               select a."adSetId" from "CampaignAdSet" a join "Campaign" c on c.id = a."campaignId"
               where c."tourId" = ts."tourId" and a."showId" = ts.id and c.type = 'tickets')) as os7
      from "MetaAdSetDaily" md
      where md."adSetId" in (
        select a."adSetId" from "CampaignAdSet" a join "Campaign" c on c.id = a."campaignId"
        where c."tourId" = ts."tourId" and a."showId" = ts.id)
    ) m on true
    left join lateral (
      select count(*) as checked_in from ticketing.tickets t
      where t.event_id::text = ts."ticketingEventId" and t.used_at is not null and t.status <> 'void'
    ) own on true
    left join lateral (
      select count(*) as checked_in from "RawRecord" r
      where r.source = 'eventbrite-attendee' and r.payload->>'showId' = ts.id and (r.payload->>'checked_in')::boolean
    ) eb on true
    where ts."tourId" = ${tour.id}
    order by ts.date`;

  const history = await prisma.$queryRaw<Array<{ showId: string; date: string; tickets: number }>>`
    select d."showId", to_char(d.date, 'YYYY-MM-DD') as date, sum(d.tickets)::int as tickets
    from "ShowDailySales" d join "TourShow" ts on ts.id = d."showId"
    where ts."tourId" = ${tour.id} group by 1, 2`;

  const now = new Date(`${today}T12:00:00Z`);
  return rows.map((row) => {
    const points = history.filter((h) => h.showId === row.id).map((h) => ({ date: h.date, ticketSales: h.tickets }));
    const momentum = calculateShowWeeklyMomentum(points, now);
    const forecast =
      row.date < today
        ? row.sold
        : calculateForecastTickets({
            currentTickets: row.sold,
            capacity: row.capacity,
            weeklyMomentum: momentum,
            showDate: row.date,
            today: now,
          });
    return {
      ...row,
      forecast,
      outlook: row.date < today ? "grey" : calculateOutlook(forecast, row.capacity),
      daysToShow: calculateDaysUntilShow(row.date, now),
    };
  });
}

// Tickets and on-sale ad spend per day across the whole tour (or one show).
export async function getDaily(tour: TourSummary, showId?: string): Promise<DailyPoint[]> {
  const sales = await prisma.$queryRaw<Array<{ date: string; tickets: number; revenue: number }>>`
    select to_char(d.date, 'YYYY-MM-DD') as date, sum(d.tickets)::int as tickets, sum(d.revenue)::float as revenue
    from "ShowDailySales" d join "TourShow" ts on ts.id = d."showId"
    where ts."tourId" = ${tour.id} ${showId ? Prisma.sql`and ts.id = ${showId}` : Prisma.empty}
    group by 1`;
  const spend = await prisma.$queryRaw<Array<{ date: string; spend: number }>>`
    select to_char(md.date, 'YYYY-MM-DD') as date, sum(md.spend)::float as spend
    from "MetaAdSetDaily" md where md."adSetId" in (${tourAdSets(tour.id, showId, true)})
    group by 1`;

  const byDate = new Map<string, DailyPoint>();
  const get = (date: string) => {
    let point = byDate.get(date);
    if (!point) {
      point = { date, tickets: 0, revenue: 0, spend: 0 };
      byDate.set(date, point);
    }
    return point;
  };
  sales.forEach((s) => Object.assign(get(s.date), { tickets: s.tickets, revenue: s.revenue }));
  spend.forEach((s) => (get(s.date).spend = s.spend));
  if (byDate.size === 0) return [];

  // Fill the gaps so the chart has one bar per day.
  const dates = [...byDate.keys()].sort();
  const end = [dates[dates.length - 1], amsterdamToday() < tour.endDate ? amsterdamToday() : tour.endDate].sort()[1];
  const out: DailyPoint[] = [];
  for (let d = dates[0]; d <= end; d = addDays(d, 1)) out.push(byDate.get(d) ?? { date: d, tickets: 0, revenue: 0, spend: 0 });
  return out;
}

// Tickets and on-sale ad spend per day for every show of a tour, from `from` up to today
// (or the tour's last day), with every day filled in. Used by the expandable rows on the overview.
export async function getDailyByShow(tour: TourSummary, from: string): Promise<Record<string, DailyPoint[]>> {
  const sales = await prisma.$queryRaw<Array<{ showId: string; date: string; tickets: number; revenue: number }>>`
    select d."showId", to_char(d.date, 'YYYY-MM-DD') as date, sum(d.tickets)::int as tickets, sum(d.revenue)::float as revenue
    from "ShowDailySales" d join "TourShow" ts on ts.id = d."showId"
    where ts."tourId" = ${tour.id} and d.date >= ${from}::date
    group by 1, 2`;
  const spend = await prisma.$queryRaw<Array<{ showId: string; date: string; spend: number }>>`
    select a."showId", to_char(md.date, 'YYYY-MM-DD') as date, sum(md.spend)::float as spend
    from (select distinct a."adSetId", a."showId" from "CampaignAdSet" a join "Campaign" c on c.id = a."campaignId"
          where c."tourId" = ${tour.id} and c.type = 'tickets' and a."showId" is not null) a
    join "MetaAdSetDaily" md on md."adSetId" = a."adSetId"
    where md.date >= ${from}::date
    group by 1, 2`;

  const today = amsterdamToday();
  const end = today < tour.endDate ? today : tour.endDate;
  const out: Record<string, DailyPoint[]> = {};
  const showIds = new Set([...sales.map((r) => r.showId), ...spend.map((r) => r.showId)]);
  for (const showId of showIds) {
    const byDate = new Map<string, DailyPoint>();
    for (let d = from; d <= end; d = addDays(d, 1)) byDate.set(d, { date: d, tickets: 0, revenue: 0, spend: 0 });
    sales.filter((r) => r.showId === showId).forEach((r) => {
      const point = byDate.get(r.date);
      if (point) Object.assign(point, { tickets: r.tickets, revenue: r.revenue });
    });
    spend.filter((r) => r.showId === showId).forEach((r) => {
      const point = byDate.get(r.date);
      if (point) point.spend = r.spend;
    });
    out[showId] = [...byDate.values()];
  }
  return out;
}

export type TourTotals = ReturnType<typeof totals>;
export function totals(shows: ShowRow[], allSpend: number) {
  const capacity = shows.reduce((sum, s) => sum + (s.capacity ?? 0), 0);
  const sold = shows.reduce((sum, s) => sum + s.sold, 0);
  const revenue = shows.reduce((sum, s) => sum + s.revenue, 0);
  const last7 = shows.reduce((sum, s) => sum + s.last7, 0);
  const prev7 = shows.reduce((sum, s) => sum + s.prev7, 0);
  const onSaleSpend = shows.reduce((sum, s) => sum + s.onSaleSpend, 0);
  const soldSinceOnSale = shows.reduce((sum, s) => sum + s.soldSinceOnSale, 0);
  const forecast = shows.some((s) => s.forecast !== null)
    ? shows.reduce((sum, s) => sum + (s.forecast ?? s.sold), 0)
    : null;
  return {
    capacity, sold, revenue, last7, prev7, adSpend: allSpend, forecast,
    onSaleSpend, soldSinceOnSale,
    // Cost per ticket = on-sale spend ÷ tickets sold since the on-sale campaign started (presale tickets left out).
    cpt: soldSinceOnSale > 0 ? onSaleSpend / soldSinceOnSale : null,
  };
}

export async function getTourAdSpend(tour: TourSummary) {
  const weekAgo = addDays(amsterdamToday(), -7);
  const [row] = await prisma.$queryRaw<
    Array<{ spend: number; spend7: number; budget: number; onSaleSpend: number; onSaleSpend7: number; onSaleBudget: number }>
  >`
    select coalesce(sum(md.spend), 0)::float as spend,
           coalesce(sum(md.spend) filter (where md.date > ${weekAgo}::date), 0)::float as spend7,
           coalesce(sum(md."dailyBudget") filter (where md.date = ${amsterdamToday()}::date), 0)::float as budget,
           coalesce(sum(md.spend) filter (where md."adSetId" in (${tourAdSets(tour.id, undefined, true)})), 0)::float as "onSaleSpend",
           coalesce(sum(md.spend) filter (where md.date > ${weekAgo}::date and md."adSetId" in (${tourAdSets(tour.id, undefined, true)})), 0)::float as "onSaleSpend7",
           coalesce(sum(md."dailyBudget") filter (where md.date = ${amsterdamToday()}::date and md."adSetId" in (${tourAdSets(tour.id, undefined, true)})), 0)::float as "onSaleBudget"
    from "MetaAdSetDaily" md where md."adSetId" in (${tourAdSets(tour.id)})`;
  return row ?? { spend: 0, spend7: 0, budget: 0, onSaleSpend: 0, onSaleSpend7: 0, onSaleBudget: 0 };
}

// ─── Campaigns of a tour, with results per show ───

export type CampaignResultRow = { showId: string | null; city: string; spend: number; linkClicks: number; results: number };
export type TourCampaign = {
  id: string;
  slug: string;
  name: string;
  type: string;
  status: string;
  spend: number;
  linkClicks: number;
  results: number;
  resultLabel: string;
  perShow: CampaignResultRow[];
};

export async function getTourCampaigns(tour: TourSummary, shows: ShowRow[]): Promise<TourCampaign[]> {
  const campaigns = await prisma.campaign.findMany({ where: { tourId: tour.id }, orderBy: { createdAt: "asc" } });
  const spendRows = await prisma.$queryRaw<
    Array<{ campaignId: string; showId: string | null; spend: number; linkClicks: number }>
  >`
    select a."campaignId", a."showId", coalesce(sum(md.spend), 0)::float as spend, coalesce(sum(md."linkClicks"), 0)::int as "linkClicks"
    from "CampaignAdSet" a join "Campaign" c on c.id = a."campaignId"
    left join "MetaAdSetDaily" md on md."adSetId" = a."adSetId"
    where c."tourId" = ${tour.id} group by 1, 2`;
  const signupRows = await prisma.$queryRaw<Array<{ campaignId: string; showId: string | null; city: string | null; count: number }>>`
    select fa."campaignId", fa."showId", lower(fa.meta->>'city') as city, count(*)::int as count
    from "FanActivity" fa join "Campaign" c on c.id = fa."campaignId"
    where c."tourId" = ${tour.id} and fa.type in ('registration', 'vote') group by 1, 2, 3`;

  return campaigns.map((campaign) => {
    const perShow: CampaignResultRow[] = shows.map((show) => {
      const spend = spendRows.find((r) => r.campaignId === campaign.id && r.showId === show.id);
      const results =
        campaign.type === "tickets"
          ? show.sold
          : signupRows
              .filter(
                (r) =>
                  r.campaignId === campaign.id &&
                  (r.showId === show.id || (!r.showId && r.city === show.city.toLowerCase()))
              )
              .reduce((sum, r) => sum + r.count, 0);
      return { showId: show.id, city: show.city, spend: spend?.spend ?? 0, linkClicks: spend?.linkClicks ?? 0, results };
    });
    const unassigned = spendRows.find((r) => r.campaignId === campaign.id && r.showId === null);
    if (unassigned && unassigned.spend > 0) {
      perShow.push({ showId: null, city: "Not tied to a show", spend: unassigned.spend, linkClicks: unassigned.linkClicks, results: 0 });
    }
    const signupTotal = signupRows.filter((r) => r.campaignId === campaign.id).reduce((sum, r) => sum + r.count, 0);
    return {
      id: campaign.id,
      slug: campaign.slug,
      name: campaign.name,
      type: campaign.type,
      status: campaign.status,
      spend: perShow.reduce((sum, r) => sum + r.spend, 0),
      linkClicks: perShow.reduce((sum, r) => sum + r.linkClicks, 0),
      results: campaign.type === "tickets" ? shows.reduce((sum, s) => sum + s.sold, 0) : signupTotal,
      resultLabel: campaign.type === "tickets" ? "tickets" : campaign.type === "signup" ? "sign-ups" : "orders",
      perShow: perShow.filter((r) => r.spend > 0 || r.results > 0),
    };
  });
}

// ─── One show ───

export async function getShowExtras(tour: TourSummary, show: ShowRow) {
  const tiers = show.ticketingEventId
    ? await prisma.$queryRaw<Array<{ tier: string | null; price: number; sold: number; checkedIn: number }>>`
        select t.tier, t.price::float as price, count(*)::int as sold, count(t.used_at)::int as "checkedIn"
        from ticketing.tickets t
        where t.event_id::text = ${show.ticketingEventId} and t.kind = 'paid' and t.status <> 'void'
        group by 1, 2 order by min(t.created_at)`
    : [];

  const adSets = await prisma.$queryRaw<
    Array<{ adSetId: string; name: string | null; campaign: string; spend: number; spend7: number; linkClicks: number; impressions: number; budget: number | null }>
  >`
    select a."adSetId", max(md."adSetName") as name, max(c.name) as campaign,
           coalesce(sum(md.spend), 0)::float as spend,
           coalesce(sum(md.spend) filter (where md.date > ${addDays(amsterdamToday(), -7)}::date), 0)::float as spend7,
           coalesce(sum(md."linkClicks"), 0)::int as "linkClicks", coalesce(sum(md.impressions), 0)::int as impressions,
           (max(md."dailyBudget") filter (where md.date = ${amsterdamToday()}::date))::float as budget
    from "CampaignAdSet" a join "Campaign" c on c.id = a."campaignId"
    left join "MetaAdSetDaily" md on md."adSetId" = a."adSetId"
    where a."showId" = ${show.id} and c."tourId" = ${tour.id} and c.type = 'tickets'
    group by a."adSetId" order by spend desc`;

  const pages = await prisma.$queryRaw<
    Array<{ kind: string; pageSlug: string; section: string | null; source: string | null; campaign: string; signups: number }>
  >`
    select p.kind, p."pageSlug", p.section, p.source, c.name as campaign,
           (select count(*) from "FanActivity" fa where fa."campaignId" = p."campaignId"
              and (fa."showId" = p."showId" or (p.source is not null and fa.meta->>'source' = p.source)))::int as signups
    from "CampaignPage" p join "Campaign" c on c.id = p."campaignId"
    where p."showId" = ${show.id} order by c."createdAt"`;

  const buyers =
    show.ticketing === "own"
      ? await prisma.$queryRaw<Array<{ ref: string; name: string | null; email: string | null; tickets: number; amount: number; at: Date; checkedIn: number }>>`
          select o.order_name as ref, o.customer_name as name, o.email, count(t.id)::int as tickets,
                 coalesce(sum(t.price), 0)::float as amount, o.created_at as at, count(t.used_at)::int as "checkedIn"
          from ticketing.orders o join ticketing.tickets t on t.shopify_order_id = o.shopify_order_id
          where t.event_id::text = ${show.ticketingEventId} and t.status <> 'void'
          group by o.shopify_order_id order by o.created_at desc limit 300`
      : show.ticketing === "eventbrite"
        ? await prisma.$queryRaw<Array<{ ref: string; name: string | null; email: string | null; tickets: number; amount: number; at: Date; checkedIn: number }>>`
            select r.payload->>'order_id' as ref, max(r.payload->'profile'->>'name') as name,
                   max(r.payload->'profile'->>'email') as email, count(*)::int as tickets,
                   coalesce(sum((r.payload->'costs'->'base_price'->>'major_value')::numeric), 0)::float as amount,
                   min((r.payload->>'created')::timestamptz) as at,
                   count(*) filter (where (r.payload->>'checked_in')::boolean)::int as "checkedIn"
            from "RawRecord" r
            where r.source = 'eventbrite-attendee' and r.payload->>'showId' = ${show.id}
              and not coalesce((r.payload->>'cancelled')::boolean, false) and not coalesce((r.payload->>'refunded')::boolean, false)
            group by 1 order by at desc limit 300`
        : [];

  const scans = show.ticketingEventId
    ? await prisma.$queryRaw<Array<{ at: Date; result: string; code: string; name: string | null }>>`
        select l.scanned_at as at, l.result::text as result, l.code, t.holder_name as name
        from ticketing.scan_log l left join ticketing.tickets t on t.id = l.ticket_id
        where t.event_id::text = ${show.ticketingEventId} order by l.scanned_at desc limit 20`
    : [];

  return { tiers, adSets, pages, buyers, scans };
}

// ─── Ticket orders across a tour (own ticketing) ───

export async function getTourOrders(tour: TourSummary, query: string) {
  const like = `%${query.trim().toLowerCase()}%`;
  return prisma.$queryRaw<
    Array<{ orderId: string; ref: string; name: string | null; email: string | null; city: string; tickets: number; voided: number; checkedIn: number; amount: number; at: Date; emailedAt: Date | null }>
  >`
    select o.shopify_order_id::text as "orderId", o.order_name as ref, o.customer_name as name, o.email,
           string_agg(distinct ts.city, ', ') as city,
           count(t.id) filter (where t.status <> 'void')::int as tickets,
           count(t.id) filter (where t.status = 'void')::int as voided,
           count(t.used_at)::int as "checkedIn",
           coalesce(sum(t.price) filter (where t.status <> 'void'), 0)::float as amount,
           o.created_at as at, o.ticket_email_sent_at as "emailedAt"
    from ticketing.orders o
    join ticketing.tickets t on t.shopify_order_id = o.shopify_order_id
    join "TourShow" ts on ts."ticketingEventId" = t.event_id::text and ts."tourId" = ${tour.id}
    where ${query.trim() === "" ? Prisma.sql`true` : Prisma.sql`(lower(o.email) like ${like} or lower(o.customer_name) like ${like} or lower(o.order_name) like ${like} or lower(t.code) like ${like} or lower(coalesce(t.holder_name, '')) like ${like})`}
    group by o.shopify_order_id order by o.created_at desc limit 200`;
}

// ─── One ticket order (own ticketing) ───

export async function getTicketOrder(orderId: string) {
  if (!/^\d+$/.test(orderId)) return null;
  const [order] = await prisma.$queryRaw<
    Array<{ orderId: string; ref: string; email: string; name: string | null; total: number; at: Date; emailedAt: Date | null; fulfilledAt: Date | null }>
  >`
    select shopify_order_id::text as "orderId", order_name as ref, email, customer_name as name, total::float as total,
           created_at as at, ticket_email_sent_at as "emailedAt", fulfilled_at as "fulfilledAt"
    from ticketing.orders where shopify_order_id = ${orderId}::bigint`;
  if (!order) return null;
  const tickets = await prisma.$queryRaw<
    Array<{ id: string; code: string; tier: string | null; price: number; holderName: string | null; holderEmail: string | null; status: string; usedAt: Date | null; voidedAt: Date | null; voidReason: string | null; city: string; date: string }>
  >`
    select t.id::text, t.code, t.tier, t.price::float as price, t.holder_name as "holderName", t.holder_email as "holderEmail",
           t.status::text as status, t.used_at as "usedAt", t.voided_at as "voidedAt", t.void_reason as "voidReason",
           e.city, to_char(e.event_date, 'YYYY-MM-DD') as date
    from ticketing.tickets t join ticketing.events e on e.id = t.event_id
    where t.shopify_order_id = ${orderId}::bigint order by e.event_date, t.shopify_line_item_id, t.unit_index`;
  const log = await prisma.$queryRaw<Array<{ at: Date; what: string; detail: string | null }>>`
    select at, what, detail from (
      select received_at as at, topic as what, coalesce(status, '') || coalesce(' · ' || left(error, 200), '') as detail
      from ticketing.webhook_log where shopify_order_id = ${orderId}::bigint
      union all
      select l.scanned_at, 'door scan', l.result::text || ' · ' || l.code
      from ticketing.scan_log l join ticketing.tickets t on t.id = l.ticket_id where t.shopify_order_id = ${orderId}::bigint
    ) x order by at desc limit 60`;
  return { order, tickets, log };
}

export async function getTicketAttention() {
  const unsent = await prisma.$queryRaw<Array<{ orderId: string; ref: string; email: string; at: Date }>>`
    select shopify_order_id::text as "orderId", order_name as ref, email, created_at as at
    from ticketing.orders where ticket_email_sent_at is null and created_at < now() - interval '2 minutes'
    order by created_at desc limit 50`;
  const errors = await prisma.$queryRaw<Array<{ orderId: string | null; topic: string; at: Date; error: string | null }>>`
    select shopify_order_id::text as "orderId", topic, received_at as at, left(error, 200) as error
    from ticketing.webhook_log where status = 'error' and received_at > now() - interval '14 days'
    order by received_at desc limit 20`;
  return { unsent, errors };
}
